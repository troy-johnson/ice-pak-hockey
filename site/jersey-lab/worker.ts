import { managerEmail } from "../src/lib/access";
import { handleArtworks } from "./artworks";
import { type Database, handleDesigns } from "./designs";

interface JerseyEnv {
  TEAM_DOMAIN: string;
  POLICY_AUD: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
  DESIGNS?: Database;
}

export default {
  async fetch(request: Request, env: JerseyEnv): Promise<Response> {
    const forbidden = () => new Response("Forbidden", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
    if (new URL(request.url).hostname !== "jerseys.icepakhockey.com") return forbidden();
    const manager = await managerEmail(request, {
      teamDomain: env.TEAM_DOMAIN,
      policyAud: env.POLICY_AUD,
      dev: false,
    });
    if (!manager) return forbidden();

    const api = await handleDesigns(request, env.DESIGNS, manager)
      ?? await handleArtworks(request, env.DESIGNS, manager);
    if (api) return api;

    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  },
};
