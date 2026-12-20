import { getDashboardStats } from "#lib/server/admin/stats.ts";
import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  return { stats: await getDashboardStats(db), lang: getLang(event) };
};
