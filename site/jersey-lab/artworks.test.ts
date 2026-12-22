import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, it } from "vitest";
import { handleArtworks } from "./artworks";
import type { Database, Statement } from "./designs";
import migration from "./migrations/0002_artwork.sql?raw";

let db: Database;
beforeEach(() => {
  const raw = new DatabaseSync(":memory:");
  raw.exec(migration);
  const statement = (query: string, values: unknown[] = []): Statement => ({
    bind: (...next) => statement(query, next),
    first: async <T>() => (raw.prepare(query).get(...(values as never[])) ?? null) as T | null,
    all: async <T>() => ({ results: raw.prepare(query).all(...(values as never[])) as T[] }),
    run: async () => raw.prepare(query).run(...(values as never[])),
  });
  db = { prepare: (query) => statement(query), batch: async () => [] };
});

const SITE = "https://jerseys.icepakhockey.com";
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const init: RequestInit = { method, headers: { "content-type": "application/json", ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await handleArtworks(new Request(SITE + path, init), db, "manager@example.com");
  if (!response) throw new Error("No response");
  return { status: response.status, body: await response.json() as any };
}
const wrap = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`;
const draft = { name: "Roundel", art: wrap('<path fill="#112233" d="M0 0L10 10Z"/>'), box: "0 0 10 10" };

it("saves a logo and lists it without its art", async () => {
  const { status, body } = await call("POST", "/api/artworks", draft);
  expect(status).toBe(201);
  const list = await call("GET", "/api/artworks");
  expect(list.body.artworks).toHaveLength(1);
  expect(list.body.artworks[0]).toMatchObject({ name: "Roundel", created_by: "manager@example.com" });
  expect(list.body.artworks[0].art).toBeUndefined();
  expect((await call("GET", `/api/artworks/${body.id}`)).body).toMatchObject({ art: draft.art, box: draft.box });
});

it("renames, archives and restores", async () => {
  const { body: { id } } = await call("POST", "/api/artworks", draft);
  expect((await call("PATCH", `/api/artworks/${id}`, { name: "New" })).body.name).toBe("New");
  expect((await call("PATCH", `/api/artworks/${id}`, { archived: true })).body.archived_at).toBeTruthy();
  expect((await call("PATCH", `/api/artworks/${id}`, { archived: false })).body.archived_at).toBeNull();
  expect((await call("PATCH", "/api/artworks/000000000000", { name: "New" })).status).toBe(404);
});

it("accepts gradients, clips and embedded images", async () => {
  const art = wrap('<defs><linearGradient id="a-1"><stop offset="0" stop-color="#112233"/></linearGradient></defs><path fill="url(#a-1)" d="M0 0Z"/><use href="#a-1"/><image href="data:image/png;base64,AAAA" width="4"/>');
  expect((await call("POST", "/api/artworks", { ...draft, art })).status).toBe(201);
});

it.each([
  "<script>alert(1)</script>", '<path onload="alert(1)" d="M0 0Z"/>', "<foreignObject></foreignObject>", '<path style="fill:red"/>',
  '<image href="https://example.com/a.png"/>', '<use href="javascript:alert(1)"/>', '<path fill="url(https://example.com/a)"/>',
  '<path d="{{ink}}"/>', "<!-- note -->", "words", '<path d="M0 0Z" onload=alert(1) />', '<image xlink:href="data:image/svg+xml;base64,AAAA"/>',
])("refuses %s", async (inside) => {
  expect((await call("POST", "/api/artworks", { ...draft, art: wrap(inside) })).status).toBe(400);
});

it("refuses a bad size, a large file and another origin", async () => {
  expect((await call("POST", "/api/artworks", { ...draft, box: "0 0 0 10" })).status).toBe(400);
  expect((await call("POST", "/api/artworks", { ...draft, art: wrap(`<path d="${"M0 0".repeat(100_001)}"/>`) })).status).toBe(413);
  expect((await call("POST", "/api/artworks", draft, { origin: "https://example.com" })).status).toBe(403);
});
