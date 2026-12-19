<script lang="ts">
  import { ArrowLeft, ArrowRight, PackageCheck, SlidersHorizontal, Truck } from "@lucide/svelte";
  import { t, type Lang } from "$lib/i18n/messages";

  let { lang = "ar", productCount }: { lang?: Lang; productCount: number } = $props();
  const Arrow = $derived(lang === "ar" ? ArrowLeft : ArrowRight);
</script>

<section class="hero" aria-label={t(lang, "brand.tagline")}>
  <div class="hero-inner">
    <div class="hero-copy">
      <p class="hero-chip">{t(lang, "hero.since")}</p>
      <h1 class="headline hero-title">
        {lang === "ar" ? "مملكة النحل عتمان الأصلي" : "Kingdom of Honey — Etman Original"}
      </h1>
      <p class="hero-subtitle">{t(lang, "hero.subtitle")}</p>
      <div class="hero-actions">
        <a class="btn-primary hero-cta" href="/honey">{t(lang, "nav.storeHoney")}<Arrow size={18} /></a>
        <a class="btn-outline hero-cta" href="/equipment">{t(lang, "nav.storeEquipment")}</a>
      </div>
      <p class="hero-count">{productCount}+ {t(lang, "hero.statProducts")}</p>
      <ul class="hero-trust">
        <li><Truck size={20} />{t(lang, "home.benefitShipping")}</li>
        <li><PackageCheck size={20} />{t(lang, "home.benefitGift")}</li>
        <li>
          <SlidersHorizontal size={20} />{lang === "ar"
            ? "أوزان ومقاسات تناسب احتياجك"
            : "Sizes to suit your needs"}
        </li>
      </ul>
    </div>

    <div class="hero-media">
      <img
        class="hero-main"
        src="/images/generated/hero-apiary.webp"
        alt={lang === "ar"
          ? "خلايا نحل خشبية في حقل برسيم وقت الغروب"
          : "Wooden beehives in a clover field at sunset"}
        width="1600"
        height="1024"
        fetchpriority="high"
      />
      <img
        class="hero-accent"
        src="/images/generated/honey-jars.webp"
        alt={lang === "ar" ? "برطمانات عسل بدرجات ذهبية مختلفة" : "Jars of honey in golden shades"}
        width="1600"
        height="1024"
      />
    </div>
  </div>
</section>

<style>
  .hero {
    position: relative;
    overflow: hidden;
    background:
      radial-gradient(60rem 30rem at 85% -10%, var(--color-honey-100), transparent 65%),
      radial-gradient(40rem 24rem at 0% 110%, var(--color-honey-200), transparent 60%),
      var(--color-paper);
  }
  .hero-inner {
    width: min(calc(100% - 2rem), 1248px);
    margin-inline: auto;
    padding-block: clamp(2.5rem, 6vw, 4.5rem);
    display: grid;
    gap: 2.5rem;
    align-items: center;
  }
  .hero-chip {
    display: inline-block;
    padding: 0.3rem 0.9rem;
    border: 1px solid var(--color-honey-300);
    border-radius: 999px;
    background: var(--color-honey-50);
    color: var(--color-honey-800);
    font-size: 0.85rem;
    font-weight: 700;
  }
  .hero-title {
    margin-top: 1.1rem;
    font-size: clamp(2.1rem, 5.5vw, 3.6rem);
    color: var(--color-cocoa-900);
    text-wrap: balance;
  }
  .hero-subtitle {
    margin-top: 1rem;
    max-width: 32rem;
    font-size: 1.075rem;
    line-height: 1.9;
    color: var(--color-cocoa-600);
  }
  .hero-actions {
    margin-top: 1.75rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .hero-cta {
    min-height: 3.25rem;
    padding-inline: 1.75rem;
    font-size: 1rem;
  }
  .hero-count {
    margin-top: 1rem;
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--color-honey-700);
  }
  .hero-trust {
    margin-top: 2rem;
    padding-top: 1.5rem;
    border-top: 1px solid var(--color-cocoa-200);
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.75rem;
    list-style: none;
  }
  .hero-trust li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--color-cocoa-700);
  }
  .hero-trust :global(svg) {
    color: var(--color-honey-600);
    flex-shrink: 0;
  }
  .hero-media {
    position: relative;
    margin-bottom: 2.5rem;
  }
  .hero-main {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 1.5rem;
    box-shadow: var(--shadow-warm-lg);
  }
  .hero-accent {
    position: absolute;
    bottom: -2.5rem;
    inset-inline-start: 1.25rem;
    width: min(46%, 17rem);
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 1rem;
    border: 4px solid var(--color-paper);
    box-shadow: var(--shadow-warm-lg);
  }
  @media (min-width: 1024px) {
    .hero-inner {
      grid-template-columns: 1fr 1.05fr;
      gap: 3.5rem;
    }
  }
  @media (max-width: 480px) {
    .hero-actions {
      flex-direction: column;
      align-items: stretch;
    }
    .hero-cta {
      width: 100%;
    }
    .hero-accent {
      width: 52%;
      inset-inline-start: 0.75rem;
    }
  }
</style>
