import { error } from "@sveltejs/kit";
import {
  findCategoryByQuery,
  getCategories,
  getDepartmentCounts,
  isDepartment,
  listProductsPage,
  PRODUCTS_PAGE_SIZE,
  resolveCategoryIds,
} from "#lib/server/store.ts";
import type { Department, SortOrder } from "#lib/server/store.ts";
import { db } from "#lib/server/db/index.ts";
import { t } from "#lib/i18n/messages.ts";
import { getLang } from "#lib/server/lang.ts";
import type { PageServerLoad } from "./$types";

const SORTS = new Set(["newest", "price-asc", "price-desc"]);

export const load: PageServerLoad = async (event) => {
  const { url } = event;
  event.setHeaders({ "cache-control": "private, max-age=60" });
  const lang = getLang(event);
  const rawQ = url.searchParams.get("q")?.toString().trim() ?? "";
  const rawCategory = url.searchParams.get("category")?.toString().trim() ?? "";
  const rawSort = url.searchParams.get("sort")?.toString() ?? "newest";
  const rawPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const sort: SortOrder = SORTS.has(rawSort) ? (rawSort as SortOrder) : "newest";
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const rawDept = url.searchParams.get("dept");
  // Header search spans the whole store. A department is selected only when
  // the visitor explicitly chooses one (or opens the unfiltered catalog).
  const department: Department | "all" = isDepartment(rawDept) ? rawDept : rawQ ? "all" : "honey";

  const [categories, departmentCounts] = await Promise.all([
    getCategories(db, lang, department === "all" ? undefined : department),
    getDepartmentCounts(db),
  ]);
  if (!categories.length) error(500, t(lang, "products.unavailable"));

  // When the query names a category (e.g. "السدر"), filter by that category
  // instead of running a plain text search, so the results come pre-filtered.
  let categorySlug = rawCategory;
  let autoCategory = false;
  if (!categorySlug && rawQ) {
    const matched = await findCategoryByQuery(
      db,
      rawQ,
      department === "all" ? undefined : department,
    );
    if (matched) {
      categorySlug = matched.slug;
      autoCategory = true;
    }
  }
  const categoryIds = await resolveCategoryIds(
    db,
    department === "all" ? undefined : department,
    categorySlug,
  );
  if (categorySlug && !categoryIds?.length && !autoCategory)
    error(404, t(lang, "products.categoryNotFound"));

  const result = await listProductsPage(
    db,
    {
      query: autoCategory && categoryIds?.length ? "" : rawQ,
      categoryIds: autoCategory && !categoryIds?.length ? [] : (categoryIds ?? []),
      department: department === "all" ? undefined : department,
      sort,
      page,
      pageSize: PRODUCTS_PAGE_SIZE,
    },
    lang,
  );

  return {
    categories,
    ...result,
    department,
    departmentCounts,
    filters: { q: rawQ, category: categorySlug, sort, page: result.page, dept: department },
  };
};
