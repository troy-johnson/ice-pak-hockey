// Local testing only: `pnpm exec wrangler dev --config jersey-lab/wrangler.dev.jsonc`.
// It has no Cloudflare Access check, so never deploy it. Production uses worker.ts.
import { handleArtworks } from "./artworks";
import { type Database, handleDesigns } from "./designs";

interface DevEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DESIGNS: Database;
}

export default {
  async fetch(request: Request, env: DevEnv): Promise<Response> {
    return (await handleDesigns(request, env.DESIGNS, "dev@localhost"))
      ?? (await handleArtworks(request, env.DESIGNS, "dev@localhost"))
      ?? env.ASSETS.fetch(request);
  },
};
