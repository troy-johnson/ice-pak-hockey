declare namespace App {
  interface Locals {
    /** The email of the signed-in Manager. Set only on manager pages. */
    manager?: string;
    /** The public data of this request, read one time from the Site Snapshot. */
    site?: Promise<import("./lib/site-snapshot").SiteData>;
    /** The Games of this request, read one time. */
    games?: Promise<import("./lib/game-format").GameSummary[]>;
  }
}
