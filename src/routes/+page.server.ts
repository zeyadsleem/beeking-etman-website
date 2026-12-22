import { getProductsBySlugs } from "#lib/server/store.ts";
import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

// Categories are intentionally not fetched here: +layout.server.ts already
// loads them once per request and SvelteKit merges layout data into page
// data, so +page.svelte keeps reading data.categories.
export const load: PageServerLoad = async (event) => {
  const lang = getLang(event);
  const [honey, equipment] = await Promise.all([
    // Homepage honey row: the 1kg jar of each kind, in Zeyad's order —
    // sidr, clover, citrus VIP, black seed (glass).
    getProductsBySlugs(
      db,
      ["honey-sidr-1kg", "honey-clover-1kg", "honey-citrus-1kg", "honey-blackseed-1kg"],
      lang,
    ),
    getProductsBySlugs(
      db,
      [
        "extractor-stainless-4f-manual",
        "foundation-export-2kg",
        "smoker-stainless",
        "beekeeper-suit-2piece",
        "swedish-box-10f",
        "frame-wood-assembled-wire-wax",
        "hive-tool-large",
        "veil-shirt-syrian",
      ],
      lang,
    ),
  ]);
  return { honey, equipment };
};
