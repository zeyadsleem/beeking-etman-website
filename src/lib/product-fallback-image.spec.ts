import { existsSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { CATALOG_PRODUCTS } from "$lib/server/catalog-data";
import { FALLBACK_IMAGES, fallbackProductImage } from "./product-fallback-image";

describe("fallbackProductImage", () => {
  it("maps by name keyword before category", () => {
    expect(fallbackProductImage({ name: "كيس بندق 250 جرام", categorySlug: "single-nuts" })).toBe(
      FALLBACK_IMAGES.hazelnut,
    );
    expect(fallbackProductImage({ name: "عسل سدر جبلي", categorySlug: "clover" })).toBe(
      FALLBACK_IMAGES.sidrJar,
    );
    expect(fallbackProductImage({ name: "شمع أساس بلدي", categorySlug: "comb-honey" })).toBe(
      FALLBACK_IMAGES.foundationWax,
    );
  });

  it("maps by category, then department", () => {
    expect(fallbackProductImage({ name: "منتج", categorySlug: "jars" })).toBe(
      FALLBACK_IMAGES.honeyJars,
    );
    expect(fallbackProductImage({ name: "منتج", categorySlug: "comb-honey" })).toBe(
      FALLBACK_IMAGES.honeycomb,
    );
    expect(fallbackProductImage({ name: "منتج", department: "equipment" })).toBe(
      FALLBACK_IMAGES.beekeeper,
    );
    expect(fallbackProductImage({ name: "منتج", department: "honey" })).toBe(
      FALLBACK_IMAGES.honeyJars,
    );
  });

  it("gives every catalog product a real, existing photo — never the logo", () => {
    for (const product of CATALOG_PRODUCTS) {
      const image = fallbackProductImage({
        name: product.name,
        nameEn: product.nameEn,
        categorySlug: product.categorySlug,
        department: product.department,
      });
      expect(image, product.slug).not.toContain("logo");
      expect(existsSync(`static${image}`), `${product.slug} -> ${image}`).toBe(true);
    }
  });
});
