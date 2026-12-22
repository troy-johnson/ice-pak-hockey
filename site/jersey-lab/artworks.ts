// The artwork API of Jersey Lab. The Worker calls it only after Cloudflare Access signs in a Manager.
//
//   GET   /api/artworks        each uploaded logo, without its art
//   GET   /api/artworks/:id    one logo, with its art
//   POST  /api/artworks        save a new logo: {name, art, box}
//   PATCH /api/artworks/:id    rename, archive, or restore
//
// The browser cleans each SVG before it sends it, and again after it loads it. This file refuses any
// SVG with a part that the browser would have removed. The art is always sent as JSON, never as a page.

import { type Database, ID, Refusal, newId, read, reply, text } from "./designs";

const MAX_ART = 400_000;
const MAX_ARTWORKS = 300;
const TAGS = "svg|g|defs|symbol|clipPath|mask|linearGradient|radialGradient|stop|path|rect|circle|ellipse|line|polyline|polygon|use|image";
const ELEMENT = new RegExp(`<(?:/(?:${TAGS})|(?:${TAGS})((?: [a-zA-Z][\\w:-]*="[^"<>]*")*) ?/?)>`, "g");
const LINK = /^(#[\w.:-]+|data:image\/(png|jpeg|webp);base64,[a-zA-Z\d+/=\s]+)$/;

const FIELDS = "id, name, created_by, created_at, updated_by, updated_at, archived_at";

function drawing(value: unknown): string {
  const refuse = () => new Refusal(400, "This artwork has parts that the lab cannot draw.");
  if (typeof value !== "string" || !value.startsWith("<svg ") || !value.endsWith("</svg>")) throw refuse();
  if (value.length > MAX_ART) throw new Refusal(413, "The artwork is too large.");
  if (value.includes("{{")) throw refuse();
  // Every tag must be on the list, and only space may stand between the tags.
  const rest = value.replace(ELEMENT, (_, attributes: string | undefined) => {
    for (const [, name, content] of (attributes ?? "").matchAll(/ ([\w:-]+)="([^"]*)"/g)) {
      if (/^on/i.test(name) || name === "style" || name === "class") throw refuse();
      if (/href$/i.test(name) ? !LINK.test(content) : /url\((?!#)|javascript:/i.test(content)) throw refuse();
    }
    return "";
  });
  if (rest.trim()) throw refuse();
  return value;
}

function viewBox(value: unknown): string {
  const parts = typeof value === "string" ? value.split(" ") : [];
  if (parts.length !== 4 || !parts.every((n) => /^-?\d{1,7}(\.\d{1,3})?$/.test(n)) || !(+parts[2] > 0 && +parts[3] > 0)) {
    throw new Refusal(400, "The artwork has no valid size.");
  }
  return parts.join(" ");
}

async function find(db: Database, id: string, art = false) {
  const row = await db.prepare(`SELECT ${FIELDS}${art ? ", art, box" : ""} FROM artworks WHERE id = ?`).bind(id).first();
  if (!row) throw new Refusal(404, "No artwork has this ID.");
  return row;
}

/** Answers a request under /api/artworks, or returns null for any other path. */
export async function handleArtworks(request: Request, db: Database | undefined, email: string): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^\/api\/artworks(?:\/([^/]+))?\/?$/.exec(url.pathname);
  if (!match) return null;
  const id = match[1];
  try {
    if (!db) throw new Refusal(503, "Artwork is not set up on this site.");
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && origin !== url.origin) throw new Refusal(403, "Forbidden.");
    if (id !== undefined && !ID.test(id)) throw new Refusal(404, "No artwork has this ID.");
    const now = new Date().toISOString();

    if (!id && request.method === "GET") {
      const { results } = await db.prepare(`SELECT ${FIELDS} FROM artworks ORDER BY created_at DESC`).all();
      return reply({ artworks: results });
    }
    if (!id && request.method === "POST") {
      const body = await read(request, MAX_ART * 2);
      const name = text(body.name, "name", 60);
      const art = drawing(body.art);
      const box = viewBox(body.box);
      const count = await db.prepare("SELECT COUNT(*) AS total FROM artworks").first<{ total: number }>();
      if ((count?.total ?? 0) >= MAX_ARTWORKS) throw new Refusal(409, `The lab holds ${MAX_ARTWORKS} uploads at most.`);
      const key = newId();
      await db.prepare(`INSERT INTO artworks (id, name, art, box, created_by, created_at, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(key, name, art, box, email, now, email, now).run();
      return reply(await find(db, key), 201);
    }
    if (id && request.method === "GET") return reply(await find(db, id, true));
    if (id && request.method === "PATCH") {
      const body = await read(request);
      await find(db, id);
      if ("name" in body) {
        await db.prepare("UPDATE artworks SET name = ?, updated_by = ?, updated_at = ? WHERE id = ?")
          .bind(text(body.name, "name", 60), email, now, id).run();
      } else if (typeof body.archived === "boolean") {
        await db.prepare("UPDATE artworks SET archived_at = ?, updated_by = ?, updated_at = ? WHERE id = ?")
          .bind(body.archived ? now : null, email, now, id).run();
      } else {
        throw new Refusal(400, "Give a new name or an archived value.");
      }
      return reply(await find(db, id));
    }
    throw new Refusal(405, "Method not allowed.");
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.message }, error.status);
    console.error(error);
    return reply({ error: "The artwork store failed. Try again." }, 500);
  }
}
