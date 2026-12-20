import { error } from "@sveltejs/kit";
import { isDepartment, type Department } from "#lib/server/store.ts";
import { loadStorePage } from "#lib/server/store-page.ts";
import { t } from "#lib/i18n/messages.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  event.setHeaders({ "cache-control": "private, max-age=60" });
  const lang = getLang(event);
  const raw = event.params.department;
  if (!isDepartment(raw)) error(404, t(lang, "products.notFound"));
  const department: Department = raw;
  return loadStorePage(event, department);
};
