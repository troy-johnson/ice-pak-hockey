// The Worker: the Astro pages, and the Cron Trigger that reads the Calendar Feed and the YouTube feed each hour.

import { handle } from "@astrojs/cloudflare/handler";
import { cache } from "cloudflare:workers";
import { syncCalendar } from "./lib/calendar-sync";
import { SITE_DATA_TAG } from "./lib/page-cache";
import { syncYouTube } from "./lib/youtube-sync";

export default {
  fetch: handle,
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(
      (async () => {
        // Each feed runs on its own, so a failure of one does not stop the other.
        const [calendar, youtube] = await Promise.allSettled([syncCalendar(), syncYouTube()]);
        console.log("Calendar Feed sync", calendar);
        console.log("YouTube feed sync", youtube);
        const changed =
          (calendar.status === "fulfilled" && (calendar.value.added || calendar.value.changed || calendar.value.removed)) ||
          (youtube.status === "fulfilled" && (youtube.value.recaps || youtube.value.shorts || youtube.value.times));
        // The cached public pages show the Games and the Notices, so a change removes them from the cache.
        if (changed) await cache.purge({ tags: [SITE_DATA_TAG] });
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
