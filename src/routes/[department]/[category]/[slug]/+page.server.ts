import { error, redirect } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import {
  getProductWithVariants,
  getRelatedProducts,
  isDepartment,
  type Department,
} from "#lib/server/store.ts";
import { db } from "#lib/server/db/index.ts";
import * as schema from "#lib/server/db/schema.ts";
import { localized } from "#lib/i18n/messages.ts";
import { t } from "#lib/i18n/messages.ts";
import { getLang } from "#lib/server/lang.ts";
import { getCategoryBySlug } from "#lib/server/categories.ts";
import { productPath } from "#lib/server/store.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  event.setHeaders({ "cache-control": "private, max-age=120" });
  const lang = getLang(event);
  const { department: rawDepartment, category: rawCategory, slug } = event.params;

  if (!isDepartment(rawDepartment)) error(404, t(lang, "products.notFound"));

  const department: Department = rawDepartment;
  const categoryNode = getCategoryBySlug(rawCategory);
  if (!categoryNode || categoryNode.department !== department) {
    error(404, t(lang, "products.notFound"));
  }

  const product = await getProductWithVariants(db, slug, lang);
  if (!product) error(404, t(lang, "products.notFound"));

  // A product has a single home in the tree: its own department + category.
  // If the URL path disagrees (e.g. old flat slug or wrong category), send a
  // permanent redirect to the canonical location so every URL collapses to one.
  const canonical = productPath(product);
  const requested = `/${department}/${rawCategory}/${slug}`;
  if (requested !== canonical) {
    throw redirect(301, canonical);
  }

  const related = await getRelatedProducts(db, product, 4, lang);
  const category = product.categoryId
    ? await db
        .select()
        .from(schema.category)
        .where(eq(schema.category.id, product.categoryId))
        .get()
    : undefined;

  return {
    product,
    related,
    categoryName: category ? localized(category.name, category.nameEn, lang) : "",
  };
};
