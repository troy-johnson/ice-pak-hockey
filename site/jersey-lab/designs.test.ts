import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { type Database, type Statement, handleDesigns } from "./designs";
import migration from "./migrations/0001_saved_designs.sql?raw";

// A small stand-in for D1 on Node's SQLite, with the migration applied. Batches run in a transaction.
function database(): Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec(migration);
  const statement = (query: string, values: unknown[] = []): Statement & { exec(): unknown } => ({
    bind: (...next) => statement(query, next),
    first: async <T>() => (raw.prepare(query).get(...(values as never[])) ?? null) as T | null,
    all: async <T>() => ({ results: raw.prepare(query).all(...(values as never[])) as T[] }),
    run: async () => raw.prepare(query).run(...(values as never[])),
    exec: () => raw.prepare(query).run(...(values as never[])),
  });
  return {
    raw,
    prepare: (query) => statement(query),
    batch: async (statements) => {
      raw.exec("BEGIN");
      try {
        const results = statements.map((s) => (s as ReturnType<typeof statement>).exec());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

const SITE = "https://jerseys.icepakhockey.com";
let db: ReturnType<typeof database>;

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const init: RequestInit = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  const response = await handleDesigns(new Request(SITE + path, init), db, "manager@example.com");
  if (!response) throw new Error("No response");
  return { status: response.status, body: await response.json() as any, headers: response.headers };
}

const draft = {
  kit: "home",
  base: "current",
  name: "Blue with gold stripes",
  settings: { body: "#123456", pattern: "split", logo_colours: { crest: { roundel: { "#233046": "#223388" } } } },
  player: "Johnson",
  number: "57",
};

beforeEach(() => {
  db = database();
});

describe("saved designs", () => {
  it("saves a design, lists it, and opens it", async () => {
    const created = await call("POST", "/api/designs", draft);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      kit: "home", base: "current", name: draft.name, head_revision: 1, revision: 1,
      created_by: "manager@example.com", archived_at: null, settings: draft.settings, player: "Johnson", number: "57",
    });
    expect(created.body.id).toMatch(/^[a-f0-9]{12}$/);
    expect(created.headers.get("cache-control")).toBe("private, no-store");

    const list = await call("GET", "/api/designs");
    expect(list.body.designs).toHaveLength(1);
    expect(list.body.designs[0].settings).toEqual(draft.settings);
    expect((await call("GET", `/api/designs/${created.body.id}`)).body.name).toBe(draft.name);
  });

  it("adds a revision and keeps the earlier one", async () => {
    const { body: saved } = await call("POST", "/api/designs", draft);
    const next = await call("POST", `/api/designs/${saved.id}/revisions`, {
      head_revision: 1, settings: { body: "#654321" }, player: "Smith", number: "9",
    });
    expect(next.status).toBe(200);
    expect(next.body).toMatchObject({ head_revision: 2, revision: 2, settings: { body: "#654321" }, player: "Smith" });
    const first = await call("GET", `/api/designs/${saved.id}?rev=1`);
    expect(first.body).toMatchObject({ revision: 1, head_revision: 2, settings: draft.settings });
    expect((await call("GET", `/api/designs/${saved.id}?rev=3`)).status).toBe(404);
  });

  it("refuses a save from an old revision and returns the latest design", async () => {
    const { body: saved } = await call("POST", "/api/designs", draft);
    const change = { settings: { body: "#000000" }, player: "Smith", number: "9" };
    expect((await call("POST", `/api/designs/${saved.id}/revisions`, { ...change, head_revision: 1 })).status).toBe(200);
    const late = await call("POST", `/api/designs/${saved.id}/revisions`, { ...change, head_revision: 1, settings: { body: "#FFFFFF" } });
    expect(late.status).toBe(409);
    expect(late.body.design).toMatchObject({ head_revision: 2, settings: { body: "#000000" } });
    const ahead = await call("POST", `/api/designs/${saved.id}/revisions`, { ...change, head_revision: 7 });
    expect(ahead.status).toBe(409);
  });

  it("lets only one of two saves from the same revision win", async () => {
    const { body: saved } = await call("POST", "/api/designs", draft);
    // The second save already read revision 1 as the head, then the first save wrote revision 2.
    db.raw.prepare("INSERT INTO revisions VALUES (?, 2, '{}', 'X', '1', 'other@example.com', 'now')").run(saved.id);
    const late = await call("POST", `/api/designs/${saved.id}/revisions`, {
      head_revision: 1, settings: {}, player: "Smith", number: "9",
    });
    expect(late.status).toBe(409);
    const count = db.raw.prepare("SELECT COUNT(*) AS n FROM revisions").get() as { n: number };
    expect(count.n).toBe(2);
  });

  it("renames, archives, and restores, and refuses a save to an archived design", async () => {
    const { body: saved } = await call("POST", "/api/designs", draft);
    expect((await call("PATCH", `/api/designs/${saved.id}`, { name: "  Gold\nstripes " })).body.name).toBe("Gold stripes");
    const archived = await call("PATCH", `/api/designs/${saved.id}`, { archived: true });
    expect(archived.body.archived_at).not.toBeNull();
    const save = await call("POST", `/api/designs/${saved.id}/revisions`, {
      head_revision: 1, settings: {}, player: "Smith", number: "9",
    });
    expect(save.status).toBe(409);
    expect((await call("PATCH", `/api/designs/${saved.id}`, { archived: false })).body.archived_at).toBeNull();
    expect((await call("DELETE", `/api/designs/${saved.id}`)).status).toBe(405);
  });

  it("refuses bad input", async () => {
    expect((await call("POST", "/api/designs", { ...draft, name: "" })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, name: "x".repeat(61) })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, base: "saved-abc" })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, number: "123" })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, settings: { body: { nested: true } } })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, settings: { "Bad Key": "x" } })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, settings: { logo_colours: { crest: { roundel: { "#233046": "red" } } } } })).status).toBe(400);
    expect((await call("POST", "/api/designs", { ...draft, settings: Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => [`field_${i.toString(26).replace(/\d/g, (d) => "qrstuvwxyz"[+d])}`, "x".repeat(40)])) })).status).toBe(413);
    const plain = await handleDesigns(new Request(`${SITE}/api/designs`, { method: "POST", body: "{}" }), db, "m");
    expect(plain?.status).toBe(415);
    expect((await call("GET", "/api/designs/not-an-id")).status).toBe(404);
    expect((await call("GET", "/api/designs/0123456789ab")).status).toBe(404);
  });

  it("refuses a write from another site", async () => {
    const response = await call("POST", "/api/designs", draft, { origin: "https://example.com" });
    expect(response.status).toBe(403);
    expect((await call("POST", "/api/designs", draft, { origin: SITE })).status).toBe(201);
  });

  it("ignores other paths and reports a missing database", async () => {
    expect(await handleDesigns(new Request(`${SITE}/team.json`), db, "m")).toBeNull();
    const missing = await handleDesigns(new Request(`${SITE}/api/designs`), undefined, "m");
    expect(missing?.status).toBe(503);
  });
});
