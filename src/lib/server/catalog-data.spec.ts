import { describe, expect, it } from "vite-plus/test";
import { addItem, distinctCartCount, type CartItem } from "#lib/cart.ts";
import { BULK_PRODUCTS, bulkVariantPrice, CATALOG_PRODUCTS } from "./catalog-data";

describe("bulk by-weight pricing", () => {
  it("prices every bulk product per gram × 250/500/1000g", () => {
    for (const [slug, bulk] of Object.entries(BULK_PRODUCTS)) {
      const product = CATALOG_PRODUCTS.find((p) => p.slug === slug);
      expect(product, slug).toBeDefined();
      expect(bulk.baseGrams).toBe(1);
      expect(bulk.options.map((o) => o.grams)).toEqual([250, 500, 1000]);
      expect(bulk.options.map((o) => o.name)).toEqual(["ربع كيلو", "نص كيلو", "كيلو"]);
      for (const option of bulk.options) {
        expect(bulkVariantPrice(product!.price, bulk.baseGrams, option.grams)).toBe(
          product!.price * option.grams,
        );
      }
    }
  });

  it("keeps different weights as distinct cart lines", () => {
    const line = (variantId: string, price: number): Omit<CartItem, "quantity"> => ({
      variantId,
      productId: "royal",
      name: "غذاء ملكات مستورد بالكمية",
      variantName: variantId,
      slug: "royal-jelly-by-quantity",
      categorySlug: "by-quantity",
      department: "equipment",
      image: "",
      price,
      stock: 999,
    });
    let items = addItem([], line("ربع كيلو", 75_000), 1);
    items = addItem(items, line("نص كيلو", 150_000), 1);
    items = addItem(items, line("ربع كيلو", 75_000), 2);
    expect(items).toHaveLength(2);
    expect(distinctCartCount(items)).toBe(2);
    expect(items.find((i) => i.variantId === "ربع كيلو")?.quantity).toBe(3);
  });
});
