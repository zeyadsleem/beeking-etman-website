import { error, redirect } from "@sveltejs/kit";
import { getProductWithVariants, productPath } from "#lib/server/store.ts";
import { db } from "#lib/server/db/index.ts";
import { t } from "#lib/i18n/messages.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const lang = getLang(event);
  const product = await getProductWithVariants(db, event.params.slug, lang);
  if (!product) error(404, t(lang, "products.notFound"));
  throw redirect(301, productPath(product));
};
