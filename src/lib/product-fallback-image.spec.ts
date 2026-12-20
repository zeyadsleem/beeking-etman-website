import { existsSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { CATALOG_PRODUCTS } from "#lib/server/catalog-data.ts";
import {
  FALLBACK_IMAGES,
  fallbackProductImage,
  isSeedLibraryImage,
  resolveProductImage,
} from "./product-fallback-image";

const img = (name: string, categorySlug?: string, department?: string) =>
  fallbackProductImage({ name, categorySlug, department });

describe("fallbackProductImage packaging/size first", () => {
  it("shows a jerrycan — not a small jar — for جركن 30 ك", () => {
    const jerrycan = img("عسل برسيم جركن 30 ك", "clover");
    expect(jerrycan).toBe(FALLBACK_IMAGES.jerrycan30kg);
    expect(jerrycan).toContain("jerrycan-30kg.webp");
    expect(jerrycan).not.toBe(img("عسل برسيم 1ك", "clover"));
    expect(jerrycan).not.toBe(img("عسل برسيم 500 جرام", "clover"));
    expect(img("جركن سعه 30 ك فارغ", "drum-30kg")).toBe(FALLBACK_IMAGES.jerrycan30kg);
    expect(img("صفيحه عسل سعه 25 ك فارغه", "other-extraction")).toBe(FALLBACK_IMAGES.jerrycan30kg);
  });

  it("shows the squeeze bottle for اسكويز, before plastic/size/type", () => {
    expect(img("عسل برسيم 1 ك بلاستيك اسكويز", "clover")).toBe(FALLBACK_IMAGES.squeezeBottle);
    expect(img("عسل موالح 1 ك اسكويز", "citrus")).toBe(FALLBACK_IMAGES.squeezeBottle);
    expect(img("برطمان اسكويز 500 جرام بالغطاء العادي", "jars")).toBe(
      FALLBACK_IMAGES.squeezeBottle,
    );
    expect(FALLBACK_IMAGES.squeezeBottle).toContain("squeeze-bottle.webp");
  });

  it("distinguishes 500g from 1kg, and plastic from glass", () => {
    const jar500 = img("عسل برسيم 500 جرام", "clover");
    const jar1kg = img("عسل برسيم 1ك", "clover");
    expect(jar500).toBe(FALLBACK_IMAGES.jar500g);
    expect(jar1kg).toBe(FALLBACK_IMAGES.jar1kgGlass);
    expect(jar500).not.toBe(jar1kg);
    // Size beats honey type: a 500g sidr/citrus is the 500g jar.
    expect(img("عسل سدر مصري 500 جرام", "sidr")).toBe(FALLBACK_IMAGES.jar500g);
    expect(img("عسل موالح 500 جرام", "citrus")).toBe(FALLBACK_IMAGES.jar500g);
    // Plastic packaging beats size and type, incl. the truncated بلاستي.
    expect(img("عسل برسيم 500 جرام بلاستيك", "clover")).toBe(FALLBACK_IMAGES.plasticJar);
    expect(img("عسل برسيم 1ك بلاستي", "clover")).toBe(FALLBACK_IMAGES.plasticJar);
    expect(img("عسل حبه البركة 1 ك بلاستيك", "black-seed")).toBe(FALLBACK_IMAGES.plasticJar);
    expect(img("عسل برسيم 5 كيلو بلاستيك", "clover")).toBe(FALLBACK_IMAGES.plasticJar);
    // Explicit 1kg glass beats type.
    expect(img("عسل برسيم 1 ك زجاج", "clover")).toBe(FALLBACK_IMAGES.jar1kgGlass);
  });

  it("keeps the honey-type image for plain 1kg / small jars", () => {
    expect(img("عسل سدر مصري 1 ك", "sidr")).toBe(FALLBACK_IMAGES.sidrJar);
    expect(img("عسل موالح 1ك", "citrus")).toBe(FALLBACK_IMAGES.citrusJar);
    expect(img("عسل موالح 150 جرام", "citrus")).toBe(FALLBACK_IMAGES.citrusJar);
    expect(img("عسل حبه البركة 1 ك", "black-seed")).toBe(FALLBACK_IMAGES.blackSeed);
    expect(FALLBACK_IMAGES.sidrJar).toContain("sidr-dark-jar.webp");
    expect(FALLBACK_IMAGES.citrusJar).toContain("citrus-jar.webp");
    expect(FALLBACK_IMAGES.blackSeed).toContain("blackseed-jar.webp");
  });

  it("maps product form before honey size/type", () => {
    expect(img("مكسرات بالعسل 370 ملي بلاستيك", "nuts-honey")).toBe(FALLBACK_IMAGES.nutsHoneyJar);
    expect(img("مكسرات بالعسل كان 400 جرام", "nuts-honey")).toBe(FALLBACK_IMAGES.nutsCan);
    expect(img("شمع بالعسل برسيم 500 جرام", "comb-honey")).toBe(FALLBACK_IMAGES.combHoney);
    expect(img("برواز شمع بالعسل موالح (سعر الكيلو)", "comb-honey")).toBe(
      FALLBACK_IMAGES.combHoney,
    );
    expect(img("علبه حبوب لقاح برسيم زجاج 125 جم", "pollen")).toBe(FALLBACK_IMAGES.pollenJar);
    expect(img("غذاء ملكات 5 جرام بلدي", "royal-jelly")).toBe(FALLBACK_IMAGES.royalJellyPot);
    expect(img("علبه بروبليس 10 جرام", "propolis")).toBe(FALLBACK_IMAGES.propolisBottle);
    // Empty royal-jelly container is packaging, not royal jelly.
    expect(img("عبوة غذاء ملكات 5 جرام فارغه", "royal-jelly")).toBe(FALLBACK_IMAGES.emptyJars);
  });

  it("keeps specific real photos for single nuts and small tools", () => {
    expect(img("كيس بندق 250 جرام", "single-nuts")).toBe(FALLBACK_IMAGES.hazelnut);
    expect(img("فستق 100 جم", "single-nuts")).toBe(FALLBACK_IMAGES.pistachio);
    expect(img("علبه جينيسنج 10 جرام", "supplements")).toBe(FALLBACK_IMAGES.ginseng);
    expect(img("طلع نخل بالكمية", "by-quantity")).toBe(FALLBACK_IMAGES.palmPollen);
    expect(img("شمع أساس بلدي", "comb-honey")).toBe(FALLBACK_IMAGES.foundationWax);
    expect(img("قناع وجه كتف سلك", "veils")).toBe(FALLBACK_IMAGES.veil);
    expect(img("لفه سلك 500 جرام", "other-tools")).toBe(FALLBACK_IMAGES.wire);
    expect(img("سوبر فيتامين 500 ملي جرام", "treatments")).toBe(FALLBACK_IMAGES.hiveTools);
  });

  it("maps equipment by form, avoiding name traps", () => {
    expect(img("مدخن استانليس", "smokers")).toBe(FALLBACK_IMAGES.smoker);
    expect(img("بدله نحال قطعتين", "other-protection")).toBe(FALLBACK_IMAGES.beeSuit);
    expect(img("أفرول بالقناع سلك", "suits")).toBe(FALLBACK_IMAGES.beeSuit);
    expect(img("قناع بالقميص سوري", "veils")).toBe(FALLBACK_IMAGES.beeSuit);
    expect(img("فراز 6 برواز استانليس من الخارج قلاب", "extractors")).toBe(
      FALLBACK_IMAGES.extractor,
    );
    expect(img("قفص فراز صاج عادي", "other-extraction")).toBe(FALLBACK_IMAGES.extractor);
    expect(img("منضج استانليس 150 ك مع مصفاه", "ripeners")).toBe(FALLBACK_IMAGES.extractor);
    expect(img("صندوق سويد 6 برواز", "swedish-parts")).toBe(FALLBACK_IMAGES.hiveBox);
    expect(img("قاعده سويد 6 برواز", "swedish-parts")).toBe(FALLBACK_IMAGES.hiveBox);
    expect(img("غطاء سويد 6 برواز", "swedish-parts")).toBe(FALLBACK_IMAGES.hiveBox);
    expect(img("برواز خشب مجمع مع سلك وشمع", "frames")).toBe(FALLBACK_IMAGES.frames);
    expect(img("برواز بلدي بلاستيك 1 دائره", "frames")).toBe(FALLBACK_IMAGES.frames);
    expect(img("غذايه بلاستيك 2 لتر", "feeders")).toBe(FALLBACK_IMAGES.feeder);
    expect(img("قفص ملكات بلاستيك بالغطاء", "queen-cages")).toBe(FALLBACK_IMAGES.queenCage);
    expect(img("حاجز ملكات بلاستيك كبير ثقيل", "queen-excluders")).toBe(
      FALLBACK_IMAGES.queenExcluder,
    );
    expect(img("أفيز حديد للخليه", "other-hive")).toBe(FALLBACK_IMAGES.queenExcluder);
    expect(img("جوانتي جلد طبيعي", "gloves")).toBe(FALLBACK_IMAGES.gloves);
    // A pollen trap is equipment, not pollen.
    expect(img("مصيده حبوب لقاح كبيره", "traps")).toBe(FALLBACK_IMAGES.hiveTools);
  });

  it("maps empty packaging by container, not contents", () => {
    expect(img("برطمان زجاج 1 ك فارغ", "jars")).toBe(FALLBACK_IMAGES.emptyJars);
    expect(img("علبه مكسرات كان 400 جرام المونيوم وغطاء بلاستيك", "jars")).toBe(
      FALLBACK_IMAGES.emptyJars,
    );
    expect(img("علبه طلع نخل", "jars")).toBe(FALLBACK_IMAGES.emptyJars);
    expect(img("كرتونه عسل سعه 12 نص ك فارغه مقاس بلاستيك", "cartons")).toBe(
      FALLBACK_IMAGES.cartons,
    );
    expect(img("علبة ملاعق عسل نحل (10 ملاعق)", "honey-spoons")).toBe(FALLBACK_IMAGES.honeySpoons);
  });

  it("maps by category, then department — never the generic group shots", () => {
    expect(img("منتج", "jars")).toBe(FALLBACK_IMAGES.emptyJars);
    expect(img("منتج", "cartons")).toBe(FALLBACK_IMAGES.cartons);
    expect(img("منتج", "queen-cages")).toBe(FALLBACK_IMAGES.queenCage);
    expect(img("منتج", "comb-honey")).toBe(FALLBACK_IMAGES.combHoney);
    expect(img("منتج", undefined, "equipment")).toBe(FALLBACK_IMAGES.hiveTools);
    expect(img("منتج", undefined, "honey")).toBe(FALLBACK_IMAGES.jar1kgGlass);
  });

  it("gives every catalog product a real, existing, non-generic photo", () => {
    expect(CATALOG_PRODUCTS.length).toBeGreaterThan(150);
    for (const product of CATALOG_PRODUCTS) {
      const image = fallbackProductImage({
        name: product.name,
        nameEn: product.nameEn,
        categorySlug: product.categorySlug,
        department: product.department,
      });
      expect(image, product.slug).not.toContain("logo");
      expect(image, product.slug).not.toBe(FALLBACK_IMAGES.honeyJars);
      expect(image, product.slug).not.toBe(FALLBACK_IMAGES.beekeeper);
      // Generated WebP binaries ship in the Cloudflare Pages deploy assets,
      // not in git (snapshot pushes are text-only), so a fresh CI checkout
      // legitimately lacks them. Assert on-disk existence only when the
      // generated-assets directory is present (local/deploy checkouts);
      // the mapping assertions above still run everywhere.
      if (existsSync("static/images/generated")) {
        expect(
          existsSync(`static${decodeURIComponent(image)}`),
          `${product.slug} -> ${image}`,
        ).toBe(true);
      }
    }
  });
});

describe("resolveProductImage read-time substitution", () => {
  const jerrycan = { name: "عسل برسيم جركن 30 ك", categorySlug: "clover" };
  const squeeze = { name: "عسل موالح 1 ك اسكويز", categorySlug: "citrus" };
  const seededJar = "/images/Beeking Etman/برطمان عسل البرسيم رقم 1.png";

  it("overrides a real-but-wrong seeded generic jar", () => {
    expect(resolveProductImage(seededJar, jerrycan)).toBe(FALLBACK_IMAGES.jerrycan30kg);
    expect(resolveProductImage(seededJar, squeeze)).toBe(FALLBACK_IMAGES.squeezeBottle);
    expect(resolveProductImage("/images/generated/honey-jars.webp", jerrycan)).toBe(
      FALLBACK_IMAGES.jerrycan30kg,
    );
    expect(resolveProductImage("/images/logo.png", jerrycan)).toBe(FALLBACK_IMAGES.jerrycan30kg);
    expect(resolveProductImage("", jerrycan)).toBe(FALLBACK_IMAGES.jerrycan30kg);
    expect(resolveProductImage(null, jerrycan)).toBe(FALLBACK_IMAGES.jerrycan30kg);
  });

  it("never overrides an uploaded or external photo", () => {
    const upload = "/media/products/123e4567-e89b-12d3-a456-426614174000.jpg";
    expect(resolveProductImage(upload, jerrycan)).toBe(upload);
    expect(resolveProductImage("https://example.com/s.jpg", jerrycan)).toBe(
      "https://example.com/s.jpg",
    );
    expect(isSeedLibraryImage(upload)).toBe(false);
    expect(isSeedLibraryImage(seededJar)).toBe(true);
    expect(isSeedLibraryImage(encodeURI(seededJar))).toBe(true);
  });
});
