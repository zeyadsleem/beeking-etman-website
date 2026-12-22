import { describe, expect, it } from "vite-plus/test";
import { distinctCartCount, type CartItem } from "./cart";
import { GRAM_WEIGHTS, VIP_PRICE_GUARDS, bulkVariantPrice } from "./catalog";
import { normalizeSearchQuery } from "./arabic-search";
import { formatEGPForLocale } from "./money";
import { CATALOG_PRODUCTS } from "../server/catalog-data";

describe("domain preservation guards", () => {
  it("VIP prices stay literal: clover 180/90, citrus 200/100 EGP", () => {
    for (const guard of VIP_PRICE_GUARDS) {
      expect(CATALOG_PRODUCTS.find((p) => p.slug === guard.slug)?.price, guard.slug).toBe(
        guard.price,
      );
    }
  });
  it("gram weights are separate 250/500/1000 variants", () => {
    expect([...GRAM_WEIGHTS]).toEqual([250, 500, 1000]);
    expect(GRAM_WEIGHTS.map((g) => bulkVariantPrice(300, 1, g))).toEqual([
      75_000, 150_000, 300_000,
    ]);
  });
  it("cart badge counts distinct types, not quantity", () => {
    const line = (variantId: string, quantity: number): CartItem => ({
      variantId,
      productId: "p",
      name: "n",
      variantName: "v",
      slug: "s",
      categorySlug: "c",
      department: "honey",
      image: "",
      price: 100,
      stock: 99,
      quantity,
    });
    expect(distinctCartCount([line("a", 5)])).toBe(1);
    expect(distinctCartCount([line("a", 5), line("b", 1)])).toBe(2);
  });
  it("instant Arabic search normalization folds alef/taa/yaa and prefixes", () => {
    expect(normalizeSearchQuery("السدر")).toBe("سدر");
    expect(normalizeSearchQuery("بالعسل")).toBe("عسل");
    expect(normalizeSearchQuery("موالح")).toBe("موالح");
    expect(normalizeSearchQuery("نواره")).toBe(normalizeSearchQuery("نوارة"));
  });
  it("money formats integer qirsh, rejects invalid", () => {
    expect(formatEGPForLocale(180_00, "en-US")).toContain("180");
    expect(formatEGPForLocale(-1, "en-US")).toBe("—");
    expect(formatEGPForLocale(1.5, "en-US")).toBe("—");
  });
});
