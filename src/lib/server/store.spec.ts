import { afterAll, describe, expect, it, vi } from "vite-plus/test";

vi.setConfig({ testTimeout: 30_000 });
import { unlinkSync, existsSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import {
  getProductWithVariants,
  getSearchSuggestions,
  listProducts,
  listProductsPage,
  resolveCartItems,
} from "./store";
import { clampLimit, findCategoryByQuery, truncateQueryToByteLimit } from "./store";
import { ftsNormalizeSqlExpr } from "./arabic";

const DB_FILE = "store-test.db";

let client: ReturnType<typeof createClient> | null = null;

async function buildDb() {
  client?.close();
  client = createClient({ url: `file:${DB_FILE}` });
  const db = drizzle(client, { schema });
  await db.run(`DROP TABLE IF EXISTS store_product_image`);
  await db.run(`DROP TABLE IF EXISTS store_product_variant`);
  await db.run(`DROP TABLE IF EXISTS store_product`);
  await db.run(`DROP TABLE IF EXISTS store_category`);
  await db.run(`DROP TRIGGER IF EXISTS store_product_fts_ai`);
  await db.run(`DROP TRIGGER IF EXISTS store_product_fts_ad`);
  await db.run(`DROP TRIGGER IF EXISTS store_product_fts_au`);
  await db.run(`DROP TABLE IF EXISTS store_product_fts`);
  await db.run(`
    CREATE TABLE store_category (
    version INTEGER NOT NULL DEFAULT 1,
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL DEFAULT 'honey', parent_id TEXT
    )`);
  await db.run(`
    CREATE TABLE store_product (
    version INTEGER NOT NULL DEFAULT 1,
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL,
      description_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL,
      category_id TEXT NOT NULL, department TEXT NOT NULL DEFAULT 'honey', featured INTEGER NOT NULL DEFAULT 0, sku TEXT, published INTEGER NOT NULL DEFAULT 1, cost_price INTEGER, weight_grams INTEGER,
      created_at INTEGER NOT NULL
    )`);
  await db.run(`
    CREATE TABLE store_product_variant (
      id TEXT PRIMARY KEY NOT NULL, product_id TEXT NOT NULL, name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    )`);
  await db.run(`
    CREATE TABLE store_product_image (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL,
      url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    )`);
  await db.run(`
    CREATE VIRTUAL TABLE store_product_fts USING fts5(
      product_id UNINDEXED,
      name,
      description,
      name_en,
      description_en,
      tokenize = 'unicode61'
    )`);
  await db.run(`
    CREATE TRIGGER store_product_fts_ai AFTER INSERT ON store_product BEGIN
      INSERT INTO store_product_fts(product_id, name, description, name_en, description_en)
      VALUES (
        new.id,
        ${ftsNormalizeSqlExpr("new.name")},
        ${ftsNormalizeSqlExpr("new.description")},
        ${ftsNormalizeSqlExpr("new.name_en")},
        ${ftsNormalizeSqlExpr("new.description_en")}
      );
    END`);
  await db.run(`
    CREATE TRIGGER store_product_fts_ad AFTER DELETE ON store_product BEGIN
      DELETE FROM store_product_fts WHERE product_id = old.id;
    END`);
  await db.run(`
    CREATE TRIGGER store_product_fts_au AFTER UPDATE ON store_product BEGIN
      DELETE FROM store_product_fts WHERE product_id = old.id;
      INSERT INTO store_product_fts(product_id, name, description, name_en, description_en)
      VALUES (
        new.id,
        ${ftsNormalizeSqlExpr("new.name")},
        ${ftsNormalizeSqlExpr("new.description")},
        ${ftsNormalizeSqlExpr("new.name_en")},
        ${ftsNormalizeSqlExpr("new.description_en")}
      );
    END`);
  const cat = (
    await db
      .insert(schema.category)
      .values({ name: "عسل السدر", nameEn: "Sidr Honey", slug: "sidr" })
      .returning({ id: schema.category.id })
  )[0];
  const p = (
    await db
      .insert(schema.product)
      .values({
        name: "عسل سدر مصري",
        nameEn: "Egyptian Sidr Honey",
        slug: "sidr-egyptian",
        description: "سدر مصري",
        descriptionEn: "Egyptian Sidr",
        price: 0,
        stock: 0,
        image: "https://example.com/s.jpg",
        categoryId: cat.id,
        featured: 1,
        createdAt: Date.now(),
      })
      .returning()
  )[0];
  const variants = await db
    .insert(schema.productVariant)
    .values([
      {
        productId: p.id,
        name: "1 ك",
        nameEn: "1kg",
        price: 700_00,
        stock: 4,
        image: "https://example.com/s.jpg",
        sortOrder: 1,
      },
      {
        productId: p.id,
        name: "500 جرام",
        nameEn: "500g",
        price: 380_00,
        stock: 6,
        image: "https://example.com/s.jpg",
        sortOrder: 0,
      },
    ])
    .returning();
  await db.insert(schema.productImage).values({
    productId: p.id,
    url: "https://example.com/s.jpg",
    sortOrder: 0,
  });
  return { db, p, cat, variants, v1: variants.find((v) => v.name === "500 جرام")! };
}

afterAll(() => {
  client?.close();
  if (existsSync(DB_FILE)) unlinkSync(DB_FILE);
});

describe("search input guards", () => {
  it("truncates over-long Arabic queries under the D1 LIKE byte cap", () => {
    const long = "ع".repeat(60);
    const out = truncateQueryToByteLimit(long);
    expect(new TextEncoder().encode(`%${out}%`).length).toBeLessThanOrEqual(50);
    expect(out.length).toBeLessThan(60);
  });

  it("keeps short queries untouched", () => {
    expect(truncateQueryToByteLimit("سدر")).toBe("سدر");
    expect(truncateQueryToByteLimit("")).toBe("");
  });

  it("clamps list limits into a bounded range", () => {
    expect(clampLimit(undefined, 12, 200)).toBe(12);
    expect(clampLimit(0, 12, 200)).toBe(1);
    expect(clampLimit(-5, 12, 200)).toBe(1);
    expect(clampLimit(1000, 12, 200)).toBe(200);
    expect(clampLimit(Number.NaN, 12, 200)).toBe(12);
    expect(clampLimit(Number.POSITIVE_INFINITY, 12, 200)).toBe(12);
    expect(clampLimit(7.9, 12, 200)).toBe(7);
  });

  it("finds categories with an over-long Arabic query without throwing", async () => {
    const { db } = await buildDb();
    const match = await findCategoryByQuery(db, "عسل السدر");
    expect(match?.slug).toBe("sidr");
    const overflow = await findCategoryByQuery(db, "ع".repeat(100));
    expect(overflow).toBeNull();
  });
});

describe("store queries with variants", () => {
  it("returns variants sorted by sortOrder with minPrice", async () => {
    const { db } = await buildDb();
    const product = await getProductWithVariants(db, "sidr-egyptian");
    expect(product?.variants.map((v) => v.name)).toEqual(["500 جرام", "1 ك"]);
    expect(product?.minPrice).toBe(380_00);
    expect(product?.images).toEqual(["https://example.com/s.jpg"]);
  });

  it("searches by name", async () => {
    const { db } = await buildDb();
    const rows = await listProducts(db, { query: "سدر" });
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("عسل سدر مصري");
  });

  it("matches diacritized and alef-variant queries against normalized index", async () => {
    const { db } = await buildDb();
    // Index holds "عسل سدر مصري" (plain); queries arrive with harakat and a
    // hamza-carrying alef form that must fold to the same tokens.
    for (const query of ["سِدْر", "مَـصر", "عَسَل"]) {
      const rows = await listProducts(db, { query });
      expect(rows.map((r) => r.slug)).toContain("sidr-egyptian");
    }
  });

  it("matches definite-article and glued-preposition queries", async () => {
    const { db } = await buildDb();
    for (const query of ["السدر", "عسل السدر", "والسدر", "بالسدر"]) {
      const rows = await listProducts(db, { query });
      expect(rows.map((r) => r.slug)).toContain("sidr-egyptian");
    }
    const suggestions = await getSearchSuggestions(db, "السدر");
    expect(suggestions.products.map((p) => p.slug)).toContain("sidr-egyptian");
    expect(suggestions.categories.map((c) => c.slug)).toContain("sidr");
  });

  it("localizes to English when lang=en", async () => {
    const { db } = await buildDb();
    const product = await getProductWithVariants(db, "sidr-egyptian", "en");
    expect(product?.name).toBe("Egyptian Sidr Honey");
    expect(product?.description).toBe("Egyptian Sidr");
    expect(product?.variants.map((v) => v.name)).toEqual(["500g", "1kg"]);
  });

  it("searches by English name", async () => {
    const { db } = await buildDb();
    const rows = await listProducts(db, { query: "Sidr" }, "en");
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Egyptian Sidr Honey");
  });

  it("returns equipment for an unrestricted store search and suggestion", async () => {
    const { db } = await buildDb();
    const [category] = await db
      .insert(schema.category)
      .values({
        name: "أدوات النحال",
        nameEn: "Apiary tools",
        slug: "apiary-tools",
        department: "equipment",
      })
      .returning();
    await db.insert(schema.product).values({
      name: "مدخن نحل استانلس",
      nameEn: "Stainless bee smoker",
      slug: "bee-smoker",
      description: "مدخن",
      descriptionEn: "Smoker",
      price: 25000,
      stock: 4,
      image: "",
      categoryId: category.id,
      department: "equipment",
      createdAt: Date.now(),
    });
    const results = await listProductsPage(db, { query: "مدخن" });
    expect(results.products.map((product) => product.slug)).toEqual(["bee-smoker"]);
    const suggestions = await getSearchSuggestions(db, "مدخن");
    expect(suggestions.products.map((product) => product.slug)).toEqual(["bee-smoker"]);
    expect((await getSearchSuggestions(db, "أدوات")).categories.map((cat) => cat.slug)).toContain(
      "apiary-tools",
    );
  });

  it("resolveCartItems joins variant info and clamps to stock", async () => {
    const { db, v1 } = await buildDb();
    const { items, missing } = await resolveCartItems(db, [{ variantId: v1.id, quantity: 99 }]);
    expect(missing).toEqual([]);
    expect(items).toHaveLength(1);
    const [first] = items;
    expect(first.variantName).toBe("500 جرام");
    expect(first.quantity).toBe(6);
    expect(first.price).toBe(380_00);
  });

  it("resolveCartItems drops unknown variants", async () => {
    const { db } = await buildDb();
    expect(await resolveCartItems(db, [{ variantId: "nope", quantity: 1 }])).toEqual({
      items: [],
      missing: ["nope"],
    });
  });
});
