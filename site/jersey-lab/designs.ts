// The saved-designs API of Jersey Lab. The Worker calls it only after Cloudflare Access
// signs in a Manager, and gives it that Manager's email.
//
//   GET   /api/designs                    each design, with the settings of its latest revision
//   GET   /api/designs/:id[?rev=n]        one design, at its latest or a given revision
//   POST  /api/designs                    save a new design
//   POST  /api/designs/:id/revisions      save a new revision; head_revision must be the latest
//   PATCH /api/designs/:id                rename, archive, or restore
//
// The browser checks each setting against the team pack. This file checks the shape and size only.

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}

interface Row {
  id: string;
  kit: string;
  base: string;
  name: string;
  head_revision: number;
  created_by: string;
  created_at: string;
  updated_by: string;
  updated_at: string;
  archived_at: string | null;
  revision: number;
  settings: string;
  player: string;
  jersey_number: string;
}

const MAX_BODY = 64 * 1024;
const MAX_SETTINGS = 16 * 1024;
export const ID = /^[a-f0-9]{12}$/;
const SLUG = /^[a-z0-9-]{1,40}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

const SELECT = `SELECT d.*, r.number AS revision, r.settings, r.player, r.jersey_number
  FROM designs d JOIN revisions r ON r.design_id = d.id`;

export class Refusal extends Error {
  constructor(readonly status: number, message: string, readonly extra: object = {}) {
    super(message);
  }
}

export function reply(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function record(row: Row) {
  return {
    id: row.id,
    kit: row.kit,
    base: row.base,
    name: row.name,
    head_revision: row.head_revision,
    revision: row.revision,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
    archived_at: row.archived_at,
    settings: JSON.parse(row.settings),
    player: row.player,
    number: row.jersey_number,
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function text(value: unknown, field: string, max: number): string {
  // Collapse runs of whitespace, so a name has no line breaks or control characters.
  const clean = typeof value === "string" ? value.replace(/[\s\p{Cc}]+/gu, " ").trim() : "";
  if (!clean || clean.length > max) throw new Refusal(400, `Give a ${field} of 1 to ${max} characters.`);
  return clean;
}

function settings(value: unknown): string {
  if (!isObject(value)) throw new Refusal(400, "Settings must be an object.");
  for (const [field, setting] of Object.entries(value)) {
    if (!/^[a-z_]{1,40}$/.test(field)) throw new Refusal(400, `Unknown setting: ${field.slice(0, 40)}.`);
    if (field === "logo_colours") {
      const valid = isObject(setting) && Object.entries(setting).every(([place, marks]) =>
        /^[a-z_]{1,20}$/.test(place) && isObject(marks) && Object.entries(marks).every(([mark, colours]) =>
          SLUG.test(mark) && isObject(colours) && Object.entries(colours).every(([source, colour]) =>
            /^(#[0-9a-fA-F]{6}|ink|accent)$/.test(source) && typeof colour === "string" && HEX.test(colour))));
      if (!valid) throw new Refusal(400, "Logo colours are not valid.");
    } else if (typeof setting !== "string" || setting.length > 40) {
      throw new Refusal(400, `The ${field} setting is not valid.`);
    }
  }
  const json = JSON.stringify(value);
  if (json.length > MAX_SETTINGS) throw new Refusal(413, "The settings are too large.");
  return json;
}

function lettering(body: Record<string, unknown>): [string, string] {
  const number = typeof body.number === "string" ? body.number : "";
  if (!/^\d{1,2}$/.test(number)) throw new Refusal(400, "Give a number of 1 or 2 digits.");
  return [text(body.player, "player name", 24), number];
}

export async function read(request: Request, max = MAX_BODY): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new Refusal(415, "Send JSON.");
  }
  const raw = await request.text();
  if (raw.length > max) throw new Refusal(413, "The request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new Refusal(400, "The request is not valid JSON.");
  }
  if (!isObject(body)) throw new Refusal(400, "Send a JSON object.");
  return body;
}

async function find(db: Database, id: string, revision?: number): Promise<Row> {
  const row = revision === undefined
    ? await db.prepare(`${SELECT} AND r.number = d.head_revision WHERE d.id = ?`).bind(id).first<Row>()
    : await db.prepare(`${SELECT} AND r.number = ? WHERE d.id = ?`).bind(revision, id).first<Row>();
  if (!row) throw new Refusal(404, revision === undefined ? "No saved design has this ID." : "This revision does not exist.");
  return row;
}

export const newId = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12);

const conflict = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/.test(error.message);

async function create(db: Database, body: Record<string, unknown>, email: string) {
  const kit = typeof body.kit === "string" && SLUG.test(body.kit) ? body.kit : null;
  const base = typeof body.base === "string" && SLUG.test(body.base) && !body.base.startsWith("saved-") ? body.base : null;
  if (!kit || !base) throw new Refusal(400, "Give the kit and the pack design.");
  const name = text(body.name, "name", 60);
  const json = settings(body.settings);
  const [player, number] = lettering(body);
  const id = newId();
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO designs (id, kit, base, name, head_revision, created_by, created_at, updated_by, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`).bind(id, kit, base, name, email, now, email, now),
    db.prepare(`INSERT INTO revisions (design_id, number, settings, player, jersey_number, created_by, created_at)
      VALUES (?, 1, ?, ?, ?, ?, ?)`).bind(id, json, player, number, email, now),
  ]);
  return record(await find(db, id));
}

async function revise(db: Database, id: string, body: Record<string, unknown>, email: string) {
  const head = body.head_revision;
  if (!Number.isInteger(head) || (head as number) < 1) throw new Refusal(400, "Give the head revision that you edited.");
  const json = settings(body.settings);
  const [player, number] = lettering(body);
  const current = await find(db, id);
  if (current.archived_at) throw new Refusal(409, "This design is archived. Restore it first.", { design: record(current) });
  const stale = () => new Refusal(409, "Another Manager saved this design after you opened it.", { design: record(current) });
  if (current.head_revision !== head) throw stale();
  const next = (head as number) + 1;
  const now = new Date().toISOString();
  try {
    // The primary key on (design_id, number) lets only one save create each revision.
    await db.batch([
      db.prepare(`INSERT INTO revisions (design_id, number, settings, player, jersey_number, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, next, json, player, number, email, now),
      db.prepare(`UPDATE designs SET head_revision = ?, updated_by = ?, updated_at = ?
        WHERE id = ? AND head_revision = ?`).bind(next, email, now, id, head),
    ]);
  } catch (error) {
    if (!conflict(error)) throw error;
    throw new Refusal(409, "Another Manager saved this design after you opened it.", { design: record(await find(db, id)) });
  }
  return record(await find(db, id));
}

async function update(db: Database, id: string, body: Record<string, unknown>, email: string) {
  await find(db, id);
  const now = new Date().toISOString();
  if ("name" in body) {
    const name = text(body.name, "name", 60);
    await db.prepare("UPDATE designs SET name = ?, updated_by = ?, updated_at = ? WHERE id = ?")
      .bind(name, email, now, id).run();
  } else if (typeof body.archived === "boolean") {
    await db.prepare("UPDATE designs SET archived_at = ?, updated_by = ?, updated_at = ? WHERE id = ?")
      .bind(body.archived ? now : null, email, now, id).run();
  } else {
    throw new Refusal(400, "Give a new name or an archived value.");
  }
  return record(await find(db, id));
}

/** Answers a request under /api/designs, or returns null for any other path. */
export async function handleDesigns(request: Request, db: Database | undefined, email: string): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^\/api\/designs(?:\/([^/]+)(\/revisions)?)?\/?$/.exec(url.pathname);
  if (!match) return null;
  const [, id, revisions] = match;
  try {
    if (!db) throw new Refusal(503, "Saved designs are not set up on this site.");
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && origin !== url.origin) throw new Refusal(403, "Forbidden.");
    if (id !== undefined && !ID.test(id)) throw new Refusal(404, "No saved design has this ID.");

    if (!id) {
      if (request.method === "GET") {
        const { results } = await db.prepare(`${SELECT} AND r.number = d.head_revision ORDER BY d.updated_at DESC`).all<Row>();
        return reply({ designs: results.map(record) });
      }
      if (request.method === "POST") return reply(await create(db, await read(request), email), 201);
    } else if (revisions) {
      if (request.method === "POST") return reply(await revise(db, id, await read(request), email));
    } else {
      if (request.method === "GET") {
        const rev = url.searchParams.get("rev");
        if (rev !== null && !/^[1-9]\d{0,5}$/.test(rev)) throw new Refusal(400, "Give a revision number.");
        return reply(record(await find(db, id, rev === null ? undefined : Number(rev))));
      }
      if (request.method === "PATCH") return reply(await update(db, id, await read(request), email));
    }
    throw new Refusal(405, "Method not allowed.");
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.message, ...error.extra }, error.status);
    console.error(error);
    return reply({ error: "The design store failed. Try again." }, 500);
  }
}
