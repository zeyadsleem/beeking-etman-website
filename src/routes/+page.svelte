<script lang="ts">
  import { ArrowLeft, ArrowRight } from "@lucide/svelte";
  import Hero from "$lib/components/Hero.svelte";
  import ProductCard from "$lib/components/ProductCard.svelte";
  import Button from "$lib/components/Button.svelte";
  import Seo from "$lib/components/Seo.svelte";
  import { organizationJsonLd, websiteJsonLd } from "$lib/seo";
  import { productPhotos } from "$lib/product-media";
  import { t } from "$lib/i18n/messages";
  import type { PageData } from "./$types";
  let { data }: { data: PageData } = $props();
  const lang = $derived(data.lang);
  const Arrow = $derived(lang === "ar" ? ArrowLeft : ArrowRight);
  const honey = $derived(data.honey.filter((p) => productPhotos(p).length).slice(0, 4));
  const equipment = $derived(data.equipment.filter((p) => productPhotos(p).length).slice(0, 4));
  const categories = $derived([
    { href: "/honey/clover", ar: "عسل البرسيم", en: "Clover honey", image: "/images/luxury/jars-lifestyle.webp" },
    { href: "/honey/sidr", ar: "عسل السدر", en: "Sidr honey", image: "/images/luxury/sidr-dark.webp" },
    { href: "/honey/nuts-honey", ar: "مكسرات بالعسل", en: "Nuts & honey", image: "/images/luxury/nuts-honey.webp" },
    { href: "/equipment/smokers", ar: "أدوات النحال", en: "Apiary tools", image: "/images/luxury/equipment-flatlay.webp" },
    { href: "/equipment/suits", ar: "ملابس الحماية", en: "Protective clothing", image: "/images/luxury/beekeeper-frame.webp" },
    { href: "/equipment/extractors", ar: "فرازات العسل", en: "Honey extractors", image: "/images/luxury/comb-macro.webp" },
  ]);
  const faqs = $derived([
    { q: lang === "ar" ? "إزاي أختار الحجم المناسب؟" : "How do I choose a size?", a: lang === "ar" ? "افتح صفحة المنتج لعرض الأوزان أو المقاسات المتاحة. السعر والصورة والكمية المتاحة بيتحدثوا مع اختيارك." : "Open a product to see available weights or sizes. The price, photo and available quantity update with your selection." },
    { q: lang === "ar" ? "تكلفة الشحن بتتحسب إزاي؟" : "How is delivery calculated?", a: lang === "ar" ? "اختار محافظتك في صفحة إتمام الطلب، وهتشوف تكلفة الشحن والإجمالي قبل تأكيد الطلب." : "Select your governorate at checkout to see the delivery cost and order total before confirming." },
    { q: lang === "ar" ? "هل أقدر أطلب عسل وأدوات مع بعض؟" : "Can I order honey and equipment together?", a: lang === "ar" ? "أيوه، ضيف المنتجات من القسمين لنفس السلة، وراجع الكميات والاختيارات قبل إتمام الطلب." : "Yes. Add products from both departments to the same cart, then review your selections and quantities at checkout." },
  ]);
</script>

<Seo title={t(lang, "home.title")} description={t(lang, "meta.home.description")} path="/" siteName={t(lang, "brand.name")} jsonLd={[organizationJsonLd(lang), websiteJsonLd(lang)]} />
<Hero {lang} productCount={data.honey.length + data.equipment.length} />
<section id="categories" class="home-section">
  <div class="section-heading"><h2 class="headline">{lang === "ar" ? "من الخلية… وإليها" : "From the hive. For the hive."}</h2><a href="/products">{t(lang, "home.allProducts")} <Arrow size={17} /></a></div>
  <div class="category-grid">
    {#each categories as category (category.href)}
      <a href={category.href} class="category-item"><div><span class="block h-full w-full"><img src={category.image} alt="" width="180" height="180" loading="lazy" fetchpriority="low" /></span></div><h3>{lang === "ar" ? category.ar : category.en}</h3></a>
    {/each}
  </div>
</section>

{#if honey.length}
<section class="home-section">
  <div class="section-heading"><h2 class="headline">{t(lang, "nav.storeHoney")}</h2><a href="/honey">{lang === "ar" ? "تسوق العسل" : "Shop honey"} <Arrow size={17} /></a></div>
  <div class="product-grid">{#each honey as product (product.id)}<ProductCard {lang} {product} />{/each}</div>
</section>
{/if}

<section class="honey-story home-section" class:english={lang === "en"} aria-label={lang === "ar" ? "من عالم النحل" : "Inside the hive"}>
  <img src="/images/luxury/comb-macro.webp" alt={lang === "ar" ? "شغالات النحل على قرص العسل" : "Bees working on a honeycomb"} loading="lazy" width="1600" height="1024" />
  <div><p class="eyebrow">{lang === "ar" ? "من الخلية" : "FROM THE HIVE"}</p><h2 class="headline">{lang === "ar" ? "وراء كل قطرة، حكاية خلية." : "Every drop begins in the hive."}</h2><a href="/about">{lang === "ar" ? "اعرف حكايتنا" : "Our story"} <Arrow size={18} /></a></div>
</section>

<section class="equipment-feature home-section">
  <div class="equipment-copy"><h2 class="headline">{lang === "ar" ? "كل أداة، ليها دور." : "Every tool has a purpose."}</h2><p>{lang === "ar" ? "من أول زيارة للخلية لحد موسم الفرز. اكتشف ملابس الحماية، أدوات الفحص، وفرازات العسل، واختار التجهيز المناسب لشغلك." : "From your first hive inspection to harvest day. Explore protective clothing, inspection tools and extractors for your apiary."}</p><Button href="/equipment" class="mt-6">{t(lang, "nav.storeEquipment")} <Arrow size={18} /></Button></div>
  <div class="equipment-photos"><img src="/images/luxury/beekeeper-frame.webp" alt={lang === "ar" ? "فحص إطار العسل في المنحل" : "Inspecting a honeycomb frame at the apiary"} width="1600" height="1024" loading="lazy" fetchpriority="low" /></div>
</section>

{#if equipment.length}
<section class="home-section">
  <div class="section-heading"><h2 class="headline">{lang === "ar" ? "تجهيزات وأدوات النحالين" : "Beekeeping tools & equipment"}</h2><a href="/equipment">{t(lang, "home.allProducts")} <Arrow size={17} /></a></div>
  <div class="product-grid">{#each equipment as product (product.id)}<ProductCard {lang} {product} />{/each}</div>
</section>
{/if}

<section class="home-section editorial-strip" aria-label={lang === "ar" ? "من المنحل إلى المائدة" : "From apiary to table"}>
  <figure><img src="/images/luxury/hero-apiary-dawn.webp" alt={lang === "ar" ? "خلايا النحل في حقل برسيم عند الفجر" : "Beehives in a clover field at dawn"} loading="lazy" width="1600" height="1067" /><figcaption>{lang === "ar" ? "مناحلنا عند الفجر" : "Our apiaries at dawn"}</figcaption></figure>
  <figure><img src="/images/luxury/honey-breakfast.webp" alt={lang === "ar" ? "عسل يُسكب على مائدة إفطار" : "Honey poured at a breakfast table"} loading="lazy" width="1600" height="1067" /><figcaption>{lang === "ar" ? "من الخلية إلى مائدتك" : "From hive to table"}</figcaption></figure>
  <figure><img src="/images/luxury/tea-honey.webp" alt={lang === "ar" ? "شاي بالعسل" : "Tea with honey"} loading="lazy" width="1600" height="1067" /><figcaption>{lang === "ar" ? "لحظة هدوء بالعسل" : "A quiet honey moment"}</figcaption></figure>
</section>

<section class="home-section faq-section"><div><h2 class="headline">{lang === "ar" ? "تسوق بسهولة" : "Shopping made simple"}</h2><p class="mt-4 text-cocoa-600">{lang === "ar" ? "إجابات سريعة تساعدك تختار وتطلب بثقة." : "A few helpful answers for a confident order."}</p></div><div>{#each faqs as faq (faq.q)}<details><summary>{faq.q}</summary><p>{faq.a}</p></details>{/each}</div></section>

<style>
  .home-section {
    width: min(calc(100% - 2rem), 1248px);
    margin-inline: auto;
    margin-top: clamp(3.5rem, 8vw, 6rem);
    scroll-margin-top: 7rem;
  }
  .section-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.75rem;
  }
  .section-heading h2,
  .home-section h2 {
    font-size: clamp(1.7rem, 3vw, 2.4rem);
  }
  .section-heading > a {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    white-space: nowrap;
    color: var(--color-honey-700);
    font-weight: 700;
  }
  .category-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 1.25rem;
  }
  .category-item {
    text-align: center;
  }
  .category-item > div {
    aspect-ratio: 4 / 3;
    border-radius: 1.25rem;
    background: var(--color-cocoa-100);
    border: 1px solid var(--color-cocoa-200);
    overflow: hidden;
    transition: border-color 0.2s, transform 0.2s;
  }
  .category-item:hover > div {
    border-color: var(--color-honey-500);
    transform: translateY(-2px);
  }
  .category-item img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
  }
  .category-item h3 {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 0.95rem;
    line-height: 1.6;
    margin-top: 0.85rem;
  }
  .product-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1.2rem;
  }
  .honey-story {
    position: relative;
    min-height: 21rem;
    border-radius: 1.5rem;
    overflow: hidden;
    background: #181307;
    color: #f5ecd5;
  }
  .honey-story > img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .honey-story > div {
    position: relative;
    display: flex;
    min-height: 21rem;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    padding: 3rem 6%;
    background: linear-gradient(90deg, transparent 25%, rgb(16 12 5 / 0.88) 78%);
  }
  .honey-story.english > div {
    background: linear-gradient(270deg, transparent 25%, rgb(16 12 5 / 0.88) 78%);
  }
  .honey-story h2 {
    max-width: 23rem;
    color: #f5ecd5;
  }
  .honey-story .eyebrow {
    color: #f0ca6a;
  }
  .honey-story a {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    margin-top: 1rem;
    color: #f0ca6a;
    font-weight: 700;
  }
  .equipment-feature {
    display: grid;
    grid-template-columns: 1fr 1.1fr;
    align-items: stretch;
    background: var(--color-cream);
    border-radius: 1.5rem;
    overflow: hidden;
  }
  .equipment-copy {
    padding: clamp(1.75rem, 4vw, 3rem);
    align-self: center;
  }
  .equipment-copy > p {
    color: var(--color-cocoa-600);
    line-height: 1.9;
    margin-top: 1rem;
    max-width: 30rem;
  }
  .equipment-photos img {
    width: 100%;
    height: 100%;
    min-height: 20rem;
    object-fit: cover;
    display: block;
  }
  .editorial-strip {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 1.25rem;
  }
  .editorial-strip figure { margin: 0; }
  .editorial-strip img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 1.25rem;
    display: block;
  }
  .editorial-strip figcaption {
    margin-top: 0.7rem;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 0.95rem;
    color: var(--color-cocoa-800);
    text-align: center;
  }
  .faq-section {
    display: grid;
    grid-template-columns: 1fr 1.4fr;
    gap: 4rem;
    padding-bottom: 1rem;
  }
  details {
    border-bottom: 1px solid var(--color-cocoa-200);
    padding: 1.25rem 0;
  }
  summary {
    cursor: pointer;
    font-family: var(--font-display);
    font-weight: 700;
    line-height: 1.7;
    padding-inline-end: 0.5rem;
  }
  details p {
    line-height: 1.9;
    color: var(--color-cocoa-600);
    margin-top: 0.75rem;
  }
  @media (max-width: 900px) {
    .category-grid {
      grid-template-columns: repeat(3, 1fr);
      gap: 1rem;
    }
    .product-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .equipment-feature {
      grid-template-columns: 1fr;
    }
    .equipment-photos img {
      min-height: 15rem;
    }
    .editorial-strip {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 1.25rem;
  }
  .editorial-strip figure { margin: 0; }
  .editorial-strip img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 1.25rem;
    display: block;
  }
  .editorial-strip figcaption {
    margin-top: 0.7rem;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 0.95rem;
    color: var(--color-cocoa-800);
    text-align: center;
  }
  .faq-section {
      gap: 2rem;
    }
  }
  @media (max-width: 600px) {
    .section-heading {
      flex-direction: column;
      align-items: start;
      gap: 0.25rem;
      margin-bottom: 1.25rem;
    }
    .category-grid {
      grid-template-columns: repeat(2, 1fr);
      gap: 1.25rem 0.75rem;
    }
    .product-grid {
      gap: 0.65rem;
    }
    .honey-story,
    .honey-story > div {
      min-height: 17rem;
    }
    .honey-story > div,
    .honey-story.english > div {
      padding: 1.5rem;
      background: linear-gradient(0deg, rgb(16 12 5 / 0.88), rgb(16 12 5 / 0.15));
    }
    .editorial-strip {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 1.25rem;
  }
  .editorial-strip figure { margin: 0; }
  .editorial-strip img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 1.25rem;
    display: block;
  }
  .editorial-strip figcaption {
    margin-top: 0.7rem;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 0.95rem;
    color: var(--color-cocoa-800);
    text-align: center;
  }
  .faq-section {
      grid-template-columns: 1fr;
      gap: 1.5rem;
    }
  }
</style>
