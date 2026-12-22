/**
 * Representative photo for a product, matched packaging/size/type FIRST.
 *
 * The catalog was seeded with a small library of real photos, so the same
 * small jar illustrated a 30kg jerrycan, a squeeze bottle, a 500g jar and a
 * 1kg plastic jar alike. The generated product set in
 * `static/images/generated/products/` now covers each packaging form, and
 * this mapping picks by what the customer actually receives, in order:
 *
 *   1. bulk / carton / squeeze / empty packaging (جركن، كرتونة، اسكويز، فارغ)
 *   2. equipment form (مدخن، فراز، بدلة، صندوق، برواز خشب، قفص ملكات…)
 *   3. product form (مكسرات بالعسل، شمع بالعسل، حبوب لقاح، غذاء ملكات…)
 *   4. honey packaging + size (بلاستيك، 500 جرام، 1ك زجاج)
 *   5. honey type (سدر، موالح، حبة البركة، برسيم)
 *   6. category, then department
 *
 * Packaging beats honey type on purpose: «عسل برسيم جركن 30 ك» is a
 * jerrycan, «عسل موالح 1 ك اسكويز» is a squeeze bottle and «عسل سدر 500
 * جرام» is the 500g jar — never the same generic jar for all of them.
 * Existing real photos stay where they are already specific and correct
 * (single-nut bags, ginseng/palm-pollen tins, veil, fork, brush, grafting
 * needle, wire, foundation wax, queen excluder, honey spoons).
 *
 * Read-time substitution (store.ts): any image under the seed library
 * (`/images/Beeking Etman/…`, `/images/generated/…`) was assigned by the
 * seed, not chosen per product, so it is re-mapped through here. Admin
 * uploads (`/media/…`) and external URLs are the product's own photo and
 * always win — see `resolveProductImage`.
 */

const PHOTO = "/images/Beeking Etman/";
const GENERATED = "/images/generated/";
const PRODUCT = "/images/generated/products/";

export const FALLBACK_IMAGES = {
  // Generated packaging / size / type set.
  jerrycan30kg: `${PRODUCT}jerrycan-30kg.webp`,
  squeezeBottle: `${PRODUCT}squeeze-bottle.webp`,
  jar500g: `${PRODUCT}jar-500g.webp`,
  jar1kgGlass: `${PRODUCT}jar-1kg-glass.webp`,
  plasticJar: `${PRODUCT}plastic-jar-1kg.webp`,
  sidrJar: `${PRODUCT}sidr-dark-jar.webp`,
  citrusJar: `${PRODUCT}citrus-jar.webp`,
  blackSeed: `${PRODUCT}blackseed-jar.webp`,
  nutsHoneyJar: `${PRODUCT}nuts-honey-jar.webp`,
  combHoney: `${PRODUCT}comb-honey.webp`,
  pollenJar: `${PRODUCT}pollen-jar.webp`,
  royalJellyPot: `${PRODUCT}royal-jelly-pot.webp`,
  propolisBottle: `${PRODUCT}propolis-raw.webp`,
  smoker: `${PRODUCT}smoker.webp`,
  beeSuit: `${PRODUCT}bee-suit.webp`,
  extractor: `${PRODUCT}extractor.webp`,
  hiveBox: `${PRODUCT}hive-box.webp`,
  frames: `${PRODUCT}frames.webp`,
  emptyJars: `${PRODUCT}empty-jars.webp`,
  cartons: `${PRODUCT}cartons.webp`,
  gloves: `${PRODUCT}gloves.webp`,
  hiveTools: `${PRODUCT}hive-tools.webp`,
  feeder: `${PRODUCT}feeder.webp`,
  queenCage: `${PRODUCT}queen-cage.webp`,
  // Real photos that are already specific/correct for their product.
  nutsCan: `${PHOTO}علبة مكسرات بالعسل.jpg`,
  hazelnut: `${PHOTO}كيس بندق 100 جرام.png`,
  pistachio: `${PHOTO}كيس فستق 100 جرام.png`,
  almond: `${PHOTO}كيس لوز 100 جرام.jpg`,
  cashew: `${PHOTO}كيس كاجو 100 جرام.png`,
  mixedNuts: `${PHOTO}كيس مكسرات مشكل 100 جرام.png`,
  ginseng: `${PHOTO}علبة الجينسينج.png`,
  palmPollen: `${PHOTO}علبة طلع النخل.png`,
  honeySpoons: `${PHOTO}ملاعق العسل.jpg`,
  dipper: `${PHOTO}مغرفة العسل.jpg`,
  veil: `${PHOTO}غطاء رأس نحال دائري.jpg`,
  wire: `${PHOTO}سلك تثبيت ستانلس.jpg`,
  fixingWheel: `${PHOTO}عجلة تثبيت السلك.jpg`,
  hiveTool: `${PHOTO}عتله نحال.jpg`,
  fork: `${PHOTO}شوكة قشط سوبر.jpg`,
  brush: `${PHOTO}فرشاة نحل.jpg`,
  grafting: `${PHOTO}ابرة تطعيم.jpg`,
  queenExcluder: `${PHOTO}حاجز ملكات.jpg`,
  foundationWax: `${PHOTO}شمع اساس.jpg`,
  // Legacy aliases kept for existing callers/tests; the rules below map to
  // the generated set instead of these generic jars.
  cloverJar: `${PRODUCT}jar-1kg-glass.webp`,
  paleJar: `${PRODUCT}citrus-jar.webp`,
  suit: `${PRODUCT}bee-suit.webp`,
  jacket: `${PRODUCT}bee-suit.webp`,
  combFrame: `${PRODUCT}comb-honey.webp`,
  combChunks: `${PRODUCT}comb-honey.webp`,
  nutsInHoney: `${PRODUCT}nuts-honey-jar.webp`,
  beePollen: `${PRODUCT}pollen-jar.webp`,
  royalJelly: `${PRODUCT}royal-jelly-pot.webp`,
  propolis: `${PRODUCT}propolis-raw.webp`,
  honeycomb: `${PRODUCT}comb-honey.webp`,
  honeyJars: `${GENERATED}honey-jars.webp`,
  beekeeper: `${GENERATED}beekeeper-work.webp`,
  apiary: `${GENERATED}hero-apiary.webp`,
} as const;

type FallbackKey = keyof typeof FALLBACK_IMAGES;

export interface FallbackProduct {
  name?: string;
  nameEn?: string;
  categorySlug?: string;
  department?: string;
}

/**
 * Fold Arabic spelling variants so one rule covers حبة/حبه البركة,
 * غذاية/غذايه, إبرة/ابرة, أفرول/افرول and Arabic-Indic digits.
 */
function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/ـ/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/**
 * Packaging subcategories sell the container, not its contents: an empty
 * nuts can / palm-pollen tin in `jars` is an empty jar, whatever the name
 * mentions. Shape still wins inside them (squeeze, carton, jerrycan).
 */
const PACKAGING_CATEGORIES = new Set([
  "packaging",
  "jars",
  "cartons",
  "lids",
  "shrink-wrap",
  "nut-netting",
  "fridge-containers",
  "empty-comb-containers",
  "fermentation-bags",
  "tape-roll",
  "drum-30kg",
  "honey-tin",
  "honey-spoons",
]);

/**
 * Ordered name rules — first match wins. Patterns are written against the
 * normalized name (ة→ه, إ/أ→ا), so e.g. غذايه also matches غذاية.
 * See the file header for the ordering rationale; the traps each block
 * guards against are noted inline.
 */
const NAME_RULES: readonly (readonly [RegExp, FallbackKey])[] = [
  // 1. Bulk & packaging form, before size/type/contents.
  [/جركن|jerrycan|(?<!\d)30\s*(ك|kg)|صفيحه|honey tin|drum/, "jerrycan30kg"],
  [/كرتون|carton/, "cartons"],
  [/اسكويز|squeeze|مضغوط/, "squeezeBottle"],
  // Empty container beats its intended contents (عبوة غذاء ملكات فارغه,
  // علب شمع بالعسل فارغه); jerrycan/carton/squeeze empties matched above.
  [/فارغ|empty/, "emptyJars"],
  // Packaging miscellany (lids, shrink, netting, tape) — not the food named.
  [/غطاء صاج|شرنك|shrink|شبكه|netting|بكره لصق|tape roll/, "emptyJars"],

  // 2. Equipment form. Traps: مصيدة حبوب لقاح is a trap, not pollen;
  // قفص فراز is an extractor cage, not a queen cage; حاجز ملكات is an
  // excluder, not a cage; صندوق/قاعدة/غطاء سويد 6 برواز is a hive box,
  // not frames; قناع سلك is a veil, not wire; لفة سلك 500 is wire, not a jar.
  [/مصيده|trap/, "hiveTools"],
  [/فراز|منضج|extractor|ripener/, "extractor"],
  [/حاجز ملكات|queen excluder|افيز/, "queenExcluder"],
  [/قفص|اقفاص|كئوس تربيه|queen cage|queen rearing/, "queenCage"],
  // غذايه (feeder) vs غذاء ملكات (royal jelly) — distinct after folding.
  [/غذايه|feeder/, "feeder"],
  [/مدخن|smoker/, "smoker"],
  // Suit/jacket/overall beats the veil it is sold with (أفرول بالقناع,
  // قناع بالقميص); a bare قناع/غطاء رأس stays the real veil photo.
  [/افرول|بدله|جاكت|قناع بالقميص|بوط|jacket|suit|boots/, "beeSuit"],
  [/جوانتي|قفاز|glove/, "gloves"],
  [/قناع|غطاء راس|veil/, "veil"],
  [/صندوق|قاعده سويد|غطاء سويد|شريحه صاج|hive box|travel hive|swedish (base|cover|box)/, "hiveBox"],
  [/شمع اساس|foundation/, "foundationWax"],
  // Wooden equipment frames, not comb honey (برواز شمع بالعسل below) and
  // not their wire/wax/plastic (برواز خشب مجمع مع سلك وشمع, برواز بلاستيك).
  [/برواز (خشب|سويد|بلدي)|براويز|اطارات|wood frame|swedish.*frame|plastic frame/, "frames"],
  [/عجله تثبيت|fixing wheel/, "fixingWheel"],
  [/سلك|wire/, "wire"],
  [/شوكه|fork/, "fork"],
  [/فرشاه|brush/, "brush"],
  [/ابره تطعيم|تطعيم|grafting/, "grafting"],
  [/عتله|hive tool/, "hiveTool"],
  [/بخاخ|spray|فيتامين|vitamin|برولز|scraper|ادوات|tools/, "hiveTools"],
  [/ملاعق|ملعقه|spoon/, "honeySpoons"],
  [/مغرفه|dipper/, "dipper"],

  // 3. Product form / contents with their own expressive image, before
  // honey packaging+size (مكسرات بالعسل 370 بلاستيك is nuts, شمع 500 is comb).
  [/مكسرات (بالعسل|في العسل).*(كان|can)|(كان|can).*(مكسرات|nuts)|nuts in honey can/, "nutsCan"],
  [/مكسرات بالعسل|مكسرات في العسل|nuts in honey|nuts & honey|honey with nuts/, "nutsHoneyJar"],
  [/بندق|hazelnut/, "hazelnut"],
  [/فستق|pistachio/, "pistachio"],
  [/لوز|almond/, "almond"],
  [/كاجو|cashew/, "cashew"],
  [/جينسينج|جينيسنج|ginseng/, "ginseng"],
  [/طلع النخل|طلع نخل|palm pollen/, "palmPollen"],
  [/غذاء ملكات|royal jelly/, "royalJellyPot"],
  [/بروبليس|عكبر|propolis/, "propolisBottle"],
  [/حبوب اللقاح|حبوب لقاح|bee pollen|pollen/, "pollenJar"],
  [/شمع بالعسل|برواز شمع|قرص|قطع شمع|comb honey|honeycomb(?! pattern)/, "combHoney"],
  [/مكسرات|nuts/, "mixedNuts"],

  // 4. Honey packaging + size, before honey type. بلاستي also catches the
  // truncated «1ك بلاستي» catalog spelling. 500 بلاستيك is the plastic jar;
  // a plain/glass 500 is the smaller 500g jar, never the 1kg jar.
  [/بلاستي|plastic/, "plasticJar"],
  [/500|نصف كيلو|نص كيلو|half/, "jar500g"],
  [/زجاج.*(1\s*ك|كيلو)|(1\s*ك|كيلو).*زجاج|glass.*1kg|1kg.*glass/, "jar1kgGlass"],

  // 5. Honey type (plain 1kg / small jars keep their type image).
  [/سدر|sidr/, "sidrJar"],
  [/موالح|citrus/, "citrusJar"],
  [/حبه البركه|black seed/, "blackSeed"],
  [/بردقوش|marjoram/, "jar1kgGlass"],
  [/برسيم|clover/, "jar1kgGlass"],
  [/عسل|honey/, "jar1kgGlass"],

  // 6. Remaining generic containers / hives.
  [/خليه|hive/, "hiveBox"],
  [/برطمان|عبوه|علبه|jar|container/, "emptyJars"],
];

const CATEGORY_IMAGES: Record<string, FallbackKey> = {
  clover: "jar1kgGlass",
  citrus: "citrusJar",
  flowers: "jar1kgGlass",
  "black-seed": "blackSeed",
  marjoram: "jar1kgGlass",
  sidr: "sidrJar",
  vib: "jar1kgGlass",
  blends: "jar1kgGlass",
  "by-quantity": "jar1kgGlass",
  "honey-tin": "jerrycan30kg",
  "nuts-honey": "nutsHoneyJar",
  "comb-honey": "combHoney",
  "royal-jelly": "royalJellyPot",
  pollen: "pollenJar",
  propolis: "propolisBottle",
  supplements: "pollenJar",
  "honey-supplements": "pollenJar",
  nuts: "mixedNuts",
  "mixed-nuts": "mixedNuts",
  "single-nuts": "mixedNuts",
  "hive-equipment": "hiveBox",
  "swedish-parts": "hiveBox",
  "travel-hive": "hiveBox",
  frames: "frames",
  "metal-sheets": "hiveBox",
  "queen-cages": "queenCage",
  feeders: "feeder",
  "queen-excluders": "queenExcluder",
  "other-hive": "hiveTools",
  extraction: "extractor",
  extractors: "extractor",
  ripeners: "extractor",
  "other-extraction": "extractor",
  protection: "beeSuit",
  veils: "veil",
  suits: "beeSuit",
  gloves: "gloves",
  "other-protection": "beeSuit",
  tools: "hiveTools",
  smokers: "smoker",
  "bee-brushes": "brush",
  traps: "hiveTools",
  grafting: "grafting",
  sprays: "hiveTools",
  "other-tools": "hiveTools",
  packaging: "emptyJars",
  jars: "emptyJars",
  cartons: "cartons",
  lids: "emptyJars",
  "shrink-wrap": "emptyJars",
  "nut-netting": "emptyJars",
  "fridge-containers": "emptyJars",
  "empty-comb-containers": "emptyJars",
  "honey-spoons": "honeySpoons",
  "fermentation-bags": "emptyJars",
  "tape-roll": "emptyJars",
  "drum-30kg": "jerrycan30kg",
  "foundation-wax": "foundationWax",
  "foundation-local": "foundationWax",
  "foundation-export": "foundationWax",
  treatments: "hiveTools",
};

export function fallbackProductImage(product: FallbackProduct): string {
  const name = normalizeName(`${product.name ?? ""} ${product.nameEn ?? ""}`);
  const category = product.categorySlug ?? "";

  // Packaging departments sell the container: shape rules only, never the
  // contents named on it (علبه مكسرات كان / علبه طلع نخل in `jars`).
  if (PACKAGING_CATEGORIES.has(category)) {
    if (/اسكويز|squeeze/.test(name)) return FALLBACK_IMAGES.squeezeBottle;
    if (/جركن|jerrycan|drum/.test(name)) return FALLBACK_IMAGES.jerrycan30kg;
    if (/كرتون|carton/.test(name)) return FALLBACK_IMAGES.cartons;
    if (/ملاعق|ملعقه|spoon/.test(name)) return FALLBACK_IMAGES.honeySpoons;
    if (category === "cartons") return FALLBACK_IMAGES.cartons;
    if (category === "drum-30kg" || category === "honey-tin") {
      return FALLBACK_IMAGES.jerrycan30kg;
    }
    if (category === "honey-spoons") return FALLBACK_IMAGES.honeySpoons;
    return FALLBACK_IMAGES.emptyJars;
  }

  for (const [pattern, key] of NAME_RULES) {
    if (pattern.test(name)) return FALLBACK_IMAGES[key];
  }
  const byCategory = category && CATEGORY_IMAGES[category];
  if (byCategory) return FALLBACK_IMAGES[byCategory];
  return product.department === "equipment"
    ? FALLBACK_IMAGES.hiveTools
    : FALLBACK_IMAGES.jar1kgGlass;
}

/**
 * True for images assigned from the seed library (real-photo folder or
 * generated set), as opposed to an admin upload (`/media/…`) or an
 * external URL. Seed-library images were reused across packaging forms,
 * so they are safe — and necessary — to re-map at read time; there is no
 * admin library picker that could have chosen one deliberately.
 */
export function isSeedLibraryImage(src: string | null | undefined): boolean {
  if (!src) return false;
  let decoded = src;
  try {
    decoded = decodeURIComponent(src);
  } catch {
    // Keep the raw value; prefix checks below still apply.
  }
  return decoded.startsWith(PHOTO) || decoded.startsWith(GENERATED);
}

/**
 * Resolve one stored image for display: placeholders and seed-library
 * photos are replaced by the packaging-correct mapping (so a seeded small
 * jar on a «جركن 30 ك» / «اسكويز» product is overridden), while an
 * uploaded (`/media/…`) or external photo always wins untouched.
 */
export function resolveProductImage(
  src: string | null | undefined,
  product: FallbackProduct,
): string {
  if (!src || /\/images\/logo\.(?:webp|png|jpe?g)$/.test(src) || src.includes("etman-wax")) {
    return fallbackProductImage(product);
  }
  if (isSeedLibraryImage(src)) return fallbackProductImage(product);
  return src;
}
