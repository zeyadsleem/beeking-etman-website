import { describe, expect, it } from "vite-plus/test";
import { filterSearchIndex, normalizeSearchText, type SearchIndex } from "./local-index";

const index: SearchIndex = {
  categories: [{ id: "1", name: "عسل VIP", slug: "vib", department: "honey" }],
  products: [
    {
      name: "عسل نوارة البرسيم 1ك VIP",
      slug: "honey-clover-1kg",
      categorySlug: "vib",
      department: "honey",
      image: "",
      minPrice: 18000,
    },
    {
      name: "عسل موالح 1ك VIP",
      slug: "honey-citrus-1kg",
      categorySlug: "vib",
      department: "honey",
      image: "",
      minPrice: 20000,
    },
  ],
};

describe("local search index", () => {
  it("normalizes Arabic prefixes and letter forms", () => {
    expect(normalizeSearchText("النوارة")).toBe("نوارة".replace("ة", "ه"));
    expect(filterSearchIndex(index, "البرسيم").products[0]?.slug).toBe("honey-clover-1kg");
    expect(filterSearchIndex(index, "موالح").products[0]?.minPrice).toBe(20000);
  });
  it("filters instantly in memory", () => {
    // Warm up JIT/module caches first; the budget keeps headroom for CI
    // coverage instrumentation and parallel workers (observed 105ms under
    // coverage vs the old 100ms budget) while still proving sub-ms queries:
    // 1000 filters in <250ms is <0.25ms per keystroke filter.
    for (let i = 0; i < 100; i++) filterSearchIndex(index, "نوارة البرسيم");
    const start = performance.now();
    for (let i = 0; i < 1000; i++) filterSearchIndex(index, "نوارة البرسيم");
    expect(performance.now() - start).toBeLessThan(250);
  });
});
