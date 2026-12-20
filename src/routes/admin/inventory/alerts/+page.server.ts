import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import { isAdminRole } from "#lib/server/admin/roles.ts";
import { listStockAlerts } from "#lib/server/admin/inventory.ts";
import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  if (!isAdminRole(event.locals.user?.role)) redirect(302, "/login");
  const lang = getLang(event);
  const result = await listStockAlerts(db, { lang });
  return { alerts: result.alerts, counts: result.counts, lang };
};
