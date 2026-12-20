import { db } from "#lib/server/db/index.ts";
import { getLang } from "#lib/server/lang.ts";
import { isAdminRole } from "#lib/server/admin/roles.ts";
import { listWarehouses } from "#lib/server/admin/inventory.ts";
import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  if (!isAdminRole(event.locals.user?.role)) redirect(302, "/login");
  const warehouses = await listWarehouses(db);
  return { warehouses, lang: getLang(event) };
};
