import { and, asc, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { CATEGORY_TREE, getCategoryBySlug } from "#lib/server/categories.ts";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import type { CartItem, CartLine } from "#lib/cart.ts";
import { localized, type Lang } from "#lib/i18n/messages.ts";
import * as schema from "#lib/server/db/schema.ts";
import {
  ftsNormalizeSqlExpr,
  normalizeArabic,
  normalizeSearchQuery,
  stripArabicPrefixes,
} from "#lib/server/arabic.ts";
import {
  fallbackProductImage,
  isSeedLibraryImage,
  resolveProductImage,
} from "#lib/product-fallback-image.ts";
import { isPlaceholderImage } from "#lib/storefront.ts";

export interface ProductVariantSummary {
  id: string;
  name: string;
  price: number;
  stock: number;
  image: string;
  sortOrder: number;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  images: string[];
  categoryId: string;
  categorySlug: string;
  department: Department;
  featured: number;
  createdAt: number;
  variants: ProductVariantSummary[];
  minPrice: number;
}

/**
 * Build the canonical hierarchical storefront URL for a product:
 * /{department}/{category-slug}/{product-slug}.
 */
export function productPath(
  product: Pick<ProductSummary, "department" | "categorySlug" | "slug">,
): string {
  return `/${product.department}/${product.categorySlug}/${product.slug}`;
}

export type SortOrder = "newest" | "price-asc" | "price-desc";

export type Department = "honey" | "equipment";

export const DEPARTMENTS: readonly Department[] = ["honey", "equipment"];

export function isDepartment(value: string | null): value is Department {
  return value === "honey" || value === "equipment";
}

/**
 * Batch-load the slug for each product's category so callers can build the
 * hierarchical /{department}/{categorySlug}/{slug} URL.
 */
export async function loadCategorySlugs(
  db: LibSQLDatabase<typeof schema>,
  productIds: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(productIds.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const cats = await db
    .select({
      productId: schema.product.id,
      slug: schema.category.slug,
    })
    .from(schema.product)
    .innerJoin(schema.category, eq(schema.product.categoryId, schema.category.id))
    .where(inArray(schema.product.id, unique));
  return new Map(cats.map((c) => [c.productId, c.slug]));
}

export interface ProductFilters {
  query?: string;
  category?: string;
  categoryIds?: string[];
  department?: Department;
  limit?: number;
  offset?: number;
  sort?: SortOrder;
}

export interface ProductPageFilters {
  query?: string;
  category?: string;
  categoryIds?: string[];
  department?: Department;
  sort?: SortOrder;
  page?: number;
  pageSize?: number;
}

export interface ProductPageResult {
  products: ProductSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const PRODUCTS_PAGE_SIZE = 12;

// D1 rejects LIKE pattern arguments above ~50 bytes; Arabic costs ~2 bytes per
// char, so uncapped queries throw HTTP 500 in production only.
export const MAX_SEARCH_QUERY_BYTES = 40;
// D1 hard-caps bound parameters at 100 per statement; ids feed an inArray().
export const FTS_MATCH_LIMIT = 64;
const MAX_LIST_LIMIT = 200;
const MAX_PAGE_SIZE = 60;

export function truncateQueryToByteLimit(
  value: string,
  maxBytes: number = MAX_SEARCH_QUERY_BYTES,
): string {
  const encoder = new TextEncoder();
  // Any code unit encodes to >= 1 byte, so a valid prefix never exceeds
  // maxBytes units; pre-slicing keeps the trim loop linear on multi-byte input.
  let out = value.length > maxBytes ? value.slice(0, maxBytes) : value;
  while (out.length > 0 && encoder.encode(out).length > maxBytes) {
    out = out.slice(0, -1);
  }
  return out;
}

export function clampLimit(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(1, Math.trunc(value)), max);
}

type VariantRow = typeof schema.productVariant.$inferSelect;
type ProductRow = typeof schema.product.$inferSelect;
type ImageRow = typeof schema.productImage.$inferSelect;
type ProductListRow = Pick<
  ProductRow,
  "id" | "name" | "nameEn" | "slug" | "categoryId" | "department" | "featured" | "createdAt"
>;

const productListColumns = {
  id: schema.product.id,
  name: schema.product.name,
  nameEn: schema.product.nameEn,
  slug: schema.product.slug,
  categoryId: schema.product.categoryId,
  department: schema.product.department,
  featured: schema.product.featured,
  createdAt: schema.product.createdAt,
};

const minPriceExpr = sql<number>`(SELECT MIN(${schema.productVariant.price}) FROM ${schema.productVariant} WHERE ${schema.productVariant.productId} = ${schema.product.id})`;

function minPriceOf(rows: readonly { price: number }[], fallback: number): number {
  return rows.length ? Math.min(...rows.map((v) => v.price)) : fallback;
}

function categoryNameCondition(q: string): SQL {
  // Both sides are normalized so diacritic/alef/taa variants match, mirroring
  // the FTS index folding (see arabic.ts).
  const condition = or(
    sql`${sql.raw(ftsNormalizeSqlExpr('"store_category"."name"'))} LIKE ${q}`,
    sql`${sql.raw(ftsNormalizeSqlExpr('"store_category"."name_en"'))} LIKE ${q}`,
  );
  if (condition === undefined) {
    throw new Error("category name condition unexpectedly empty");
  }
  return condition;
}

function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const list = map.get(key(row)) ?? [];
    list.push(row);
    map.set(key(row), list);
  }
  return map;
}

export function withVariants(
  rows: readonly (ProductRow | ProductListRow)[],
  variantsByProduct: Map<string, VariantRow[]>,
  imagesByProduct: Map<string, ImageRow[]> = new Map(),
  lang: Lang = "ar",
  categorySlugByProduct: Map<string, string> = new Map(),
): ProductSummary[] {
  return rows.map((row) => {
    const variants = (variantsByProduct.get(row.id) ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const gallery = (imagesByProduct.get(row.id) ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
      .map((i) => i.url)
      .filter((url) => !isPlaceholderImage(url));
    // Seed-library photos were reused across packaging forms (the same
    // small jar for a 30kg jerrycan, a squeeze bottle and a 500g jar), so
    // they are re-mapped packaging-first at read time — the live catalog
    // converges without a re-seed. Admin uploads (/media/…) and external
    // URLs are the product's own photo: they always win, and seed-library
    // rows are dropped rather than mixed into a real gallery.
    const fallback = fallbackProductImage({
      name: row.name,
      nameEn: row.nameEn,
      categorySlug: categorySlugByProduct.get(row.id) ?? "",
      department: row.department,
    });
    const ownGallery = gallery.filter((url) => !isSeedLibraryImage(url));
    const images = ownGallery.length ? ownGallery : [fallback];
    return {
      id: row.id,
      name: localized(row.name, row.nameEn, lang),
      slug: row.slug,
      description: "description" in row ? localized(row.description, row.descriptionEn, lang) : "",
      image: images[0] ?? "",
      images,
      categoryId: row.categoryId,
      categorySlug: categorySlugByProduct.get(row.id) ?? "",
      department:
        row.department === "honey" || row.department === "equipment" ? row.department : "honey",
      featured: row.featured,
      createdAt: row.createdAt,
      variants: variants.map((v) => ({
        ...v,
        name: localized(v.name, v.nameEn, lang),
        // Uploaded variant photo wins; placeholder/seed-library variant
        // photos resolve to the product's (already packaging-correct) image.
        image: isPlaceholderImage(v.image) || isSeedLibraryImage(v.image) ? images[0] : v.image,
      })),
      minPrice: minPriceOf(variants, 0),
    };
  });
}

async function loadVariantsForProducts(
  db: LibSQLDatabase<typeof schema>,
  productIds: string[],
): Promise<Map<string, VariantRow[]>> {
  if (productIds.length === 0) return new Map();
  const variants = await db
    .select()
    .from(schema.productVariant)
    .where(inArray(schema.productVariant.productId, productIds));
  return groupBy(variants, (v) => v.productId);
}

async function loadImagesForProducts(
  db: LibSQLDatabase<typeof schema>,
  productIds: string[],
): Promise<Map<string, ImageRow[]>> {
  if (productIds.length === 0) return new Map();
  const images = await db
    .select()
    .from(schema.productImage)
    .where(inArray(schema.productImage.productId, productIds));
  return groupBy(images, (i) => i.productId);
}

export async function getCategories(
  db: LibSQLDatabase<typeof schema>,
  lang: Lang = "ar",
  department?: Department,
): Promise<{ id: string; name: string; slug: string; department: Department }[]> {
  const conditions: SQL[] = [];
  if (department) {
    conditions.push(
      or(eq(schema.category.department, department), sql`${schema.category.department} IS NULL`)!,
    );
  }
  conditions.push(isNull(schema.category.parentId));
  const where = and(...conditions);
  const rows = await db.select().from(schema.category).where(where);
  const sectionOrder = new Map(
    CATEGORY_TREE.filter((c) => c.parentSlug === undefined).map((c, i) => [c.slug, i]),
  );
  return rows
    .sort((a, b) => (sectionOrder.get(a.slug) ?? 999) - (sectionOrder.get(b.slug) ?? 999))
    .map((c) => ({
      id: c.id,
      name: localized(c.name, c.nameEn, lang),
      slug: c.slug,
      department: c.department === "equipment" ? ("equipment" as const) : ("honey" as const),
    }));
}

/**
 * Resolve a category slug (department-level section OR subcategory) to the set
 * of category ids whose products should be shown. Selecting a section includes
 * every subcategory beneath it so the storefront needs no per-product filters.
 * Returns null when the slug does not belong to the department.
 */
export async function resolveCategoryIds(
  db: LibSQLDatabase<typeof schema>,
  department: Department | undefined,
  slug: string,
): Promise<string[] | null> {
  if (!slug) return [];
  const node = getCategoryBySlug(slug);

  const cat = await db
    .select({ id: schema.category.id })
    .from(schema.category)
    .where(
      and(
        eq(schema.category.slug, slug),
        department
          ? or(
              eq(schema.category.department, department),
              sql`${schema.category.department} IS NULL`,
            )
          : undefined,
      ),
    )
    .get();
  if (!cat) return null;

  // A subcategory (or a legacy slug absent from the tree) matches only its own
  // products; a department-level section also includes its subcategories.
  if (node?.parentSlug !== undefined || node === undefined) return [cat.id];

  const childSlugs = CATEGORY_TREE.filter((c) => c.parentSlug === node.slug).map((c) => c.slug);
  if (childSlugs.length === 0) return [cat.id];

  const children = await db
    .select({ id: schema.category.id })
    .from(schema.category)
    .where(inArray(schema.category.slug, childSlugs));
  return [cat.id, ...children.map((c) => c.id)];
}

export async function findCategoryByQuery(
  db: LibSQLDatabase<typeof schema>,
  query: string,
  department?: Department,
): Promise<{ id: string; slug: string } | null> {
  const truncated = truncateQueryToByteLimit(query.trim());
  // Category names may themselves carry the article ("عسل السدر") while the
  // shopper types it bare, or vice versa — try both spellings.
  const patterns = [
    ...new Set([`%${normalizeSearchQuery(truncated)}%`, `%${normalizeArabic(truncated)}%`]),
  ];
  const conds: SQL[] = [or(...patterns.map((q) => categoryNameCondition(q)))!];
  if (department) {
    conds.push(
      or(eq(schema.category.department, department), sql`${schema.category.department} IS NULL`)!,
    );
  }
  // Shortest matching name wins: "حبة البركة" must resolve to the black-seed
  // subcategory, not its longer-named parent section that also contains it.
  const row = await db
    .select()
    .from(schema.category)
    .where(and(...conds))
    .orderBy(asc(sql`length(${schema.category.name})`))
    .get();
  return row ? { id: row.id, slug: row.slug } : null;
}

export async function getDepartmentCounts(
  db: LibSQLDatabase<typeof schema>,
): Promise<Record<Department, number>> {
  const rows = await db
    .select({ department: schema.product.department, count: sql<number>`count(*)` })
    .from(schema.product)
    .groupBy(schema.product.department);
  const counts: Record<Department, number> = { honey: 0, equipment: 0 };
  for (const row of rows) {
    if (row.department === "honey" || row.department === "equipment") {
      counts[row.department] = Number(row.count);
    }
  }
  return counts;
}

function toFtsQuery(query: string): string {
  // Tokens are normalized with the same folding the FTS triggers apply at
  // index time (arabic.ts), so undiacritized/alef-unified user input matches.
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => normalizeArabic(token))
    .filter((token) => token.length > 0)
    .map((token) => {
      // "السدر" must match indexed "سدر"; "بالعسل" must match both the glued
      // token in names like "مكسرات بالعسل" and bare "عسل".
      const variants = [...new Set([token, stripArabicPrefixes(token)])];
      const group = variants.map((v) => `"${v.replaceAll('"', '""')}"*`).join(" OR ");
      return variants.length > 1 ? `(${group})` : group;
    })
    .join(" AND ");
}

async function searchProductIds(
  db: LibSQLDatabase<typeof schema>,
  query: string,
  limit: number,
): Promise<string[]> {
  const rows = (await db.all(sql`
    SELECT product_id
    FROM store_product_fts
    WHERE store_product_fts MATCH ${toFtsQuery(query)}
    ORDER BY rank
    LIMIT ${limit}
  `)) as { product_id: string }[];
  return rows.map((r) => r.product_id);
}

async function buildProductWhere(
  db: LibSQLDatabase<typeof schema>,
  filters: Pick<ProductFilters, "query" | "categoryIds" | "department">,
): Promise<{ where: SQL | undefined; none: boolean }> {
  const conds: SQL[] = [];
  if (filters.query) {
    const ids = await searchProductIds(db, filters.query, FTS_MATCH_LIMIT);
    if (ids.length === 0) return { where: undefined, none: true };
    conds.push(inArray(schema.product.id, ids));
  }
  if (filters.categoryIds?.length) {
    conds.push(inArray(schema.product.categoryId, filters.categoryIds));
  }
  if (filters.department) {
    conds.push(eq(schema.product.department, filters.department));
  }
  return { where: conds.length ? and(...conds) : undefined, none: false };
}

function orderByFor(sort: SortOrder, minPrice: SQL<number>) {
  switch (sort) {
    case "price-asc":
      return asc(minPrice);
    case "price-desc":
      return desc(minPrice);
    default:
      return desc(schema.product.createdAt);
  }
}

export async function listProducts(
  db: LibSQLDatabase<typeof schema>,
  filters: ProductFilters = {},
  lang: Lang = "ar",
): Promise<ProductSummary[]> {
  const { where, none } = await buildProductWhere(db, filters);
  if (none) return [];
  const rows = await db
    .select(productListColumns)
    .from(schema.product)
    .where(where)
    .orderBy(orderByFor(filters.sort ?? "newest", minPriceExpr))
    .limit(clampLimit(filters.limit, MAX_LIST_LIMIT, MAX_LIST_LIMIT))
    .offset(filters.offset ?? 0);
  const ids = rows.map((r) => r.id);
  const [variants, images, categorySlugs] = await Promise.all([
    loadVariantsForProducts(db, ids),
    loadImagesForProducts(db, ids),
    loadCategorySlugs(db, ids),
  ]);
  return withVariants(rows, variants, images, lang, categorySlugs);
}

export async function listProductsPage(
  db: LibSQLDatabase<typeof schema>,
  filters: ProductPageFilters = {},
  lang: Lang = "ar",
): Promise<ProductPageResult> {
  const requestedPage = Math.max(1, filters.page ?? 1);
  const pageSize = clampLimit(
    filters.pageSize ?? PRODUCTS_PAGE_SIZE,
    PRODUCTS_PAGE_SIZE,
    MAX_PAGE_SIZE,
  );
  const { where, none } = await buildProductWhere(db, filters);
  if (none) {
    return { products: [], total: 0, page: 1, pageSize, totalPages: 0 };
  }
  const [totalRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.product)
    .where(where);
  const total = totalRow?.count ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(requestedPage, Math.max(1, totalPages));
  const rows = await db
    .select(productListColumns)
    .from(schema.product)
    .where(where)
    .orderBy(orderByFor(filters.sort ?? "newest", minPriceExpr))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const ids = rows.map((r) => r.id);
  const [variants, images, categorySlugs] = await Promise.all([
    loadVariantsForProducts(db, ids),
    loadImagesForProducts(db, ids),
    loadCategorySlugs(db, ids),
  ]);
  const summaries = withVariants(rows, variants, images, lang, categorySlugs);
  return { products: summaries, total, page, pageSize, totalPages };
}

export interface SearchSuggestionProduct {
  name: string;
  slug: string;
  categorySlug: string;
  department: Department;
  image: string;
  minPrice: number;
}

export async function getSearchSuggestions(
  db: LibSQLDatabase<typeof schema>,
  query: string,
  lang: Lang = "ar",
): Promise<{
  products: SearchSuggestionProduct[];
  categories: { id: string; name: string; slug: string; department: Department }[];
}> {
  const trimmed = truncateQueryToByteLimit(query.trim());
  const patterns = [
    ...new Set([`%${normalizeSearchQuery(trimmed)}%`, `%${normalizeArabic(trimmed)}%`]),
  ];
  const [ids, categoryRows] = await Promise.all([
    searchProductIds(db, trimmed, 6),
    db
      .select()
      .from(schema.category)
      .where(or(...patterns.map((pattern) => categoryNameCondition(pattern)))!)
      .orderBy(asc(sql`length(${schema.category.name})`))
      .limit(3),
  ]);
  const categories = categoryRows.map((c) => ({
    id: c.id,
    name: localized(c.name, c.nameEn, lang),
    slug: c.slug,
    department: c.department === "equipment" ? ("equipment" as const) : ("honey" as const),
  }));
  const rows = ids.length
    ? await db
        .select({
          id: schema.product.id,
          name: schema.product.name,
          nameEn: schema.product.nameEn,
          slug: schema.product.slug,
          categoryId: schema.product.categoryId,
          department: schema.product.department,
        })
        .from(schema.product)
        .where(inArray(schema.product.id, ids))
    : [];
  const [variants, categorySlugs, images] = await Promise.all([
    loadVariantsForProducts(
      db,
      rows.map((r) => r.id),
    ),
    loadCategorySlugs(
      db,
      rows.map((r) => r.id),
    ),
    loadImagesForProducts(
      db,
      rows.map((r) => r.id),
    ),
  ]);
  const products: SearchSuggestionProduct[] = rows.map((row) => {
    const vs = variants.get(row.id) ?? [];
    return {
      name: localized(row.name, row.nameEn, lang),
      slug: row.slug,
      categorySlug: categorySlugs.get(row.id) ?? "",
      department:
        row.department === "honey" || row.department === "equipment" ? row.department : "honey",
      // Own uploaded photo wins; a seed-library gallery row is re-mapped
      // packaging-first instead of showing the reused generic jar.
      image: resolveProductImage(
        (images.get(row.id) ?? [])
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
          .find((i) => !isPlaceholderImage(i.url) && !isSeedLibraryImage(i.url))?.url,
        {
          name: row.name,
          nameEn: row.nameEn,
          categorySlug: categorySlugs.get(row.id) ?? "",
          department: row.department,
        },
      ),
      minPrice: minPriceOf(vs, 0),
    };
  });
  return { products, categories };
}

/** Compact whole-catalog index prefetched once so suggestion filtering is local/instant.
 *  Two unparameterized queries only — inArray over ~183 ids would exceed D1's
 *  100 bound-parameter limit. */
export async function getSearchIndex(db: LibSQLDatabase<typeof schema>, lang: Lang = "ar") {
  const [rows, categoryRows, minRows] = await Promise.all([
    db
      .select({
        id: schema.product.id,
        name: schema.product.name,
        nameEn: schema.product.nameEn,
        slug: schema.product.slug,
        department: schema.product.department,
        price: schema.product.price,
        categorySlug: schema.category.slug,
      })
      .from(schema.product)
      .innerJoin(schema.category, eq(schema.product.categoryId, schema.category.id))
      .where(eq(schema.product.published, true)),
    db.select().from(schema.category),
    db
      .select({
        productId: schema.productVariant.productId,
        minPrice: sql<number>`min(${schema.productVariant.price})`,
      })
      .from(schema.productVariant)
      .groupBy(schema.productVariant.productId),
  ]);
  const minByProduct = new Map(minRows.map((r) => [r.productId, r.minPrice]));
  return {
    categories: categoryRows.map((c) => ({
      id: c.id,
      name: localized(c.name, c.nameEn, lang),
      slug: c.slug,
      department: c.department === "equipment" ? ("equipment" as const) : ("honey" as const),
    })),
    products: rows.map((row) => ({
      name: localized(row.name, row.nameEn, lang),
      slug: row.slug,
      categorySlug: row.categorySlug,
      department: row.department === "equipment" ? ("equipment" as const) : ("honey" as const),
      image: resolveProductImage(undefined, {
        name: row.name,
        nameEn: row.nameEn,
        categorySlug: row.categorySlug,
        department: row.department,
      }),
      minPrice: minByProduct.get(row.id) ?? row.price,
    })),
  };
}

export async function getProductsBySlugs(
  db: LibSQLDatabase<typeof schema>,
  slugs: string[],
  lang: Lang = "ar",
): Promise<ProductSummary[]> {
  if (slugs.length === 0) return [];
  const rows = await db
    .select(productListColumns)
    .from(schema.product)
    .where(inArray(schema.product.slug, slugs));
  const ids = rows.map((r) => r.id);
  const [variants, images, categorySlugs] = await Promise.all([
    loadVariantsForProducts(db, ids),
    loadImagesForProducts(db, ids),
    loadCategorySlugs(db, ids),
  ]);
  const bySlug = new Map(
    withVariants(rows, variants, images, lang, categorySlugs).map((p) => [p.slug, p]),
  );
  return slugs.flatMap((slug) => {
    const product = bySlug.get(slug);
    return product ? [product] : [];
  });
}

export async function getProductWithVariants(
  db: LibSQLDatabase<typeof schema>,
  slug: string,
  lang: Lang = "ar",
): Promise<ProductSummary | null> {
  const row = await db.select().from(schema.product).where(eq(schema.product.slug, slug)).get();
  if (!row) return null;
  const [variants, images, categorySlugs] = await Promise.all([
    loadVariantsForProducts(db, [row.id]),
    loadImagesForProducts(db, [row.id]),
    loadCategorySlugs(db, [row.id]),
  ]);
  const list = withVariants([row], variants, images, lang, categorySlugs);
  return list[0];
}

export async function getRelatedProducts(
  db: LibSQLDatabase<typeof schema>,
  product: Pick<ProductSummary, "id" | "categoryId">,
  limit = 4,
  lang: Lang = "ar",
): Promise<ProductSummary[]> {
  const rows = await db
    .select(productListColumns)
    .from(schema.product)
    .where(
      and(eq(schema.product.categoryId, product.categoryId), ne(schema.product.id, product.id)),
    )
    .orderBy(desc(schema.product.featured), desc(schema.product.createdAt))
    .limit(clampLimit(limit, 4, 24));
  const ids = rows.map((r) => r.id);
  const [variants, images, categorySlugs] = await Promise.all([
    loadVariantsForProducts(db, ids),
    loadImagesForProducts(db, ids),
    loadCategorySlugs(db, ids),
  ]);
  return withVariants(rows, variants, images, lang, categorySlugs);
}

export interface ResolvedCart {
  items: CartItem[];
  missing: string[];
}

export async function resolveCartItems(
  db: LibSQLDatabase<typeof schema>,
  lines: CartLine[],
  lang: Lang = "ar",
): Promise<ResolvedCart> {
  if (lines.length === 0) return { items: [], missing: [] };
  const items: CartItem[] = [];
  const missingSet = new Set<string>();

  const ids = [...new Set(lines.map((l) => l.variantId))];
  const variants = await db
    .select()
    .from(schema.productVariant)
    .where(inArray(schema.productVariant.id, ids));
  if (variants.length === 0) {
    for (const id of ids) missingSet.add(id);
  } else {
    const products = await db
      .select()
      .from(schema.product)
      .where(inArray(schema.product.id, [...new Set(variants.map((v) => v.productId))]));
    const productById = new Map(products.map((p) => [p.id, p]));
    const variantById = new Map(variants.map((v) => [v.id, v]));
    const categorySlugs = await loadCategorySlugs(db, [...productById.keys()]);
    for (const line of lines) {
      const v = variantById.get(line.variantId);
      const p = v ? productById.get(v.productId) : undefined;
      if (!v || !p) {
        missingSet.add(line.variantId);
        continue;
      }
      items.push({
        variantId: v.id,
        productId: p.id,
        name: localized(p.name, p.nameEn, lang),
        variantName: localized(v.name, v.nameEn, lang),
        slug: p.slug,
        categorySlug: categorySlugs.get(p.id) ?? "",
        department: p.department,
        image: resolveProductImage(v.image, {
          name: p.name,
          nameEn: p.nameEn,
          categorySlug: categorySlugs.get(p.id) ?? "",
          department: p.department,
        }),
        price: v.price,
        stock: v.stock,
        quantity: Math.min(line.quantity, v.stock),
      });
    }
  }

  return { items, missing: [...missingSet] };
}
