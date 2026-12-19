/**
 * Representative photo for a product that has no photo of its own.
 *
 * Most catalog rows were seeded with the logo placeholder (or no gallery
 * image at all). Rather than re-seeding a live database — the seed refuses
 * to run once orders exist — the storefront substitutes the closest real
 * photo at read time, and the seed uses the same mapping for fresh
 * databases. A product's own uploaded/seeded photo always wins; this only
 * fills the placeholder gap, so prices, stock and orders are untouched.
 */

const PHOTO = "/images/Beeking Etman/";
const GENERATED = "/images/generated/";

export const FALLBACK_IMAGES = {
  cloverJar: `${PHOTO}برطمان عسل البرسيم رقم 1.png`,
  paleJar: `${PHOTO}برطمان عسل فاتح.jpg`,
  sidrJar: `${PHOTO}برطمان السدر المصرى.jpg`,
  blackSeed: `${PHOTO}عسل حبة البركة.jpg`,
  plasticJar: `${PHOTO}عسل 1 كيلو برسيم بلاستيك.png`,
  squeezeBottle: `${PHOTO}زجاجة عسل مضغوطة.jpg`,
  combFrame: `${PHOTO}برواز البرسيم.png`,
  combChunks: `${PHOTO}قطع شمع العسل.jpg`,
  nutsInHoney: `${PHOTO}مكسرات في العسل.jpg`,
  nutsCan: `${PHOTO}علبة مكسرات بالعسل.jpg`,
  hazelnut: `${PHOTO}كيس بندق 100 جرام.png`,
  pistachio: `${PHOTO}كيس فستق 100 جرام.png`,
  almond: `${PHOTO}كيس لوز 100 جرام.jpg`,
  cashew: `${PHOTO}كيس كاجو 100 جرام.png`,
  mixedNuts: `${PHOTO}كيس مكسرات مشكل 100 جرام.png`,
  beePollen: `${PHOTO}علبة حبوب اللقاح البرسيم 125 جرام.png`,
  royalJelly: `${PHOTO}غذاء ملكات النحل.jpg`,
  propolis: `${PHOTO}علبة البروبليس.jpg`,
  ginseng: `${PHOTO}علبة الجينسينج.png`,
  palmPollen: `${PHOTO}علبة طلع النخل.png`,
  honeySpoons: `${PHOTO}ملاعق العسل.jpg`,
  dipper: `${PHOTO}مغرفة العسل.jpg`,
  suit: `${PHOTO}بدلة النحالين سحاب امامي.jpg`,
  jacket: `${PHOTO}جاكت حماية نحال.jpg`,
  veil: `${PHOTO}غطاء رأس نحال دائري.jpg`,
  gloves: `${PHOTO}جوانتي حماية نحال.jpg`,
  smoker: `${PHOTO}مدخن نحل استانليس.jpg`,
  extractor: `${PHOTO}فراز يدوي 4 برواز ستانلس.jpg`,
  wire: `${PHOTO}سلك تثبيت ستانلس.jpg`,
  hiveTool: `${PHOTO}عتله نحال.jpg`,
  fork: `${PHOTO}شوكة قشط سوبر.jpg`,
  brush: `${PHOTO}فرشاة نحل.jpg`,
  grafting: `${PHOTO}ابرة تطعيم.jpg`,
  hiveBox: `${PHOTO}صندوق نحل.jpg`,
  queenExcluder: `${PHOTO}حاجز ملكات.jpg`,
  foundationWax: `${PHOTO}شمع اساس.jpg`,
  feeder: `${PHOTO}غذاية نحل.jpg`,
  honeyJars: `${GENERATED}honey-jars.webp`,
  honeycomb: `${GENERATED}honeycomb-close.webp`,
  beekeeper: `${GENERATED}beekeeper-work.webp`,
  apiary: `${GENERATED}hero-apiary.webp`,
} as const;

type FallbackKey = keyof typeof FALLBACK_IMAGES;

/** Name keywords win over the category: a hazelnut bag in "nuts" is a hazelnut. */
const NAME_RULES: readonly (readonly [RegExp, FallbackKey])[] = [
  [/مكسرات بالعسل|مكسرات في العسل|nuts in honey|nuts & honey/, "nutsCan"],
  [/بندق|hazelnut/, "hazelnut"],
  [/فستق|pistachio/, "pistachio"],
  [/لوز|almond/, "almond"],
  [/كاجو|cashew/, "cashew"],
  [/غذاء ملكات|royal jelly/, "royalJelly"],
  [/بروبليس|عكبر|propolis/, "propolis"],
  [/جينسينج|ginseng/, "ginseng"],
  [/طلع النخل|palm pollen/, "palmPollen"],
  [/حبوب اللقاح|حبوب لقاح|bee pollen|pollen/, "beePollen"],
  [/شمع أساس|شمع اساس|foundation/, "foundationWax"],
  [/قرص|شمع العسل|برواز عسل|comb honey|honeycomb/, "honeycomb"],
  [/سدر|sidr/, "sidrJar"],
  [/حبة البركة|black seed/, "blackSeed"],
  [/موالح|citrus/, "paleJar"],
  [/بردقوش|marjoram/, "paleJar"],
  [/برسيم|clover/, "cloverJar"],
  [/مدخن|smoker/, "smoker"],
  [/فراز|extractor/, "extractor"],
  [/بدلة|suit/, "suit"],
  [/جاكت|jacket/, "jacket"],
  [/جوانتي|قفاز|glove/, "gloves"],
  [/غطاء رأس|قناع|veil/, "veil"],
  [/فرشاة|brush/, "brush"],
  [/عتلة|عتله|hive tool/, "hiveTool"],
  [/شوكة|fork/, "fork"],
  [/تطعيم|grafting/, "grafting"],
  [/حاجز ملكات|queen excluder/, "queenExcluder"],
  [/غذاية|feeder/, "feeder"],
  [/صندوق|خلية|hive box|travel hive/, "hiveBox"],
  [/سلك|wire/, "wire"],
  [/ملاعق|ملعقة|spoon/, "honeySpoons"],
  [/مغرفة|dipper/, "dipper"],
  [/برطمان|jar/, "honeyJars"],
  [/مكسرات|nuts/, "mixedNuts"],
  [/عسل|honey/, "honeyJars"],
];

const CATEGORY_IMAGES: Record<string, FallbackKey> = {
  clover: "cloverJar",
  citrus: "paleJar",
  flowers: "paleJar",
  "black-seed": "blackSeed",
  marjoram: "paleJar",
  sidr: "sidrJar",
  vib: "honeyJars",
  blends: "honeyJars",
  "by-quantity": "honeyJars",
  "honey-tin": "honeyJars",
  "nuts-honey": "nutsCan",
  "comb-honey": "honeycomb",
  "royal-jelly": "royalJelly",
  pollen: "beePollen",
  propolis: "propolis",
  supplements: "beePollen",
  "honey-supplements": "beePollen",
  nuts: "mixedNuts",
  "mixed-nuts": "mixedNuts",
  "single-nuts": "mixedNuts",
  "hive-equipment": "hiveBox",
  "swedish-parts": "hiveBox",
  "travel-hive": "hiveBox",
  frames: "combFrame",
  "metal-sheets": "wire",
  "queen-cages": "queenExcluder",
  feeders: "feeder",
  "queen-excluders": "queenExcluder",
  "other-hive": "beekeeper",
  extraction: "extractor",
  extractors: "extractor",
  ripeners: "extractor",
  "other-extraction": "beekeeper",
  protection: "suit",
  veils: "veil",
  suits: "suit",
  gloves: "gloves",
  "other-protection": "suit",
  tools: "hiveTool",
  smokers: "smoker",
  "bee-brushes": "brush",
  traps: "beekeeper",
  grafting: "grafting",
  sprays: "beekeeper",
  "other-tools": "hiveTool",
  packaging: "honeyJars",
  jars: "honeyJars",
  cartons: "honeyJars",
  lids: "honeyJars",
  "shrink-wrap": "honeyJars",
  "nut-netting": "mixedNuts",
  "fridge-containers": "honeyJars",
  "empty-comb-containers": "combChunks",
  "honey-spoons": "honeySpoons",
  "fermentation-bags": "honeyJars",
  "tape-roll": "honeyJars",
  "drum-30kg": "honeyJars",
  "foundation-wax": "foundationWax",
  "foundation-local": "foundationWax",
  "foundation-export": "foundationWax",
  treatments: "beekeeper",
};

export function fallbackProductImage(product: {
  name?: string;
  nameEn?: string;
  categorySlug?: string;
  department?: string;
}): string {
  const name = `${product.name ?? ""} ${product.nameEn ?? ""}`.toLowerCase();
  for (const [pattern, key] of NAME_RULES) {
    if (pattern.test(name)) return FALLBACK_IMAGES[key];
  }
  const byCategory = product.categorySlug && CATEGORY_IMAGES[product.categorySlug];
  if (byCategory) return FALLBACK_IMAGES[byCategory];
  return product.department === "equipment" ? FALLBACK_IMAGES.beekeeper : FALLBACK_IMAGES.honeyJars;
}
