<script lang="ts">
  import { MetaTags, JsonLd } from "svelte-meta-tags";
  import { canonicalUrl } from "#lib/site.ts";
  import type { JsonLdObject } from "#lib/seo.ts";
  import type { Lang } from "#lib/i18n/messages.ts";

  let {
    title,
    description,
    path,
    siteName,
    lang = "ar",
    image = "/images/logo.png",
    noindex = false,
    ogType = "website",
    jsonLd = [],
  }: {
    title: string;
    description: string;
    /** Site-absolute pathname (canonical strips query strings). */
    path: string;
    /** Localized brand name for og:site_name (t(lang, "brand.name")). */
    siteName?: string;
    lang?: Lang;
    image?: string;
    noindex?: boolean;
    ogType?: "website" | "product";
    jsonLd?: JsonLdObject[];
  } = $props();

  const canonical = $derived(canonicalUrl(path));
  const absoluteImage = $derived(image.startsWith("http") ? image : canonicalUrl(image));
</script>

<!-- SEO meta/OG/Twitter/JSON-LD rendered by svelte-meta-tags (ready library);
     canonical/absolute URLs stay single-sourced in #lib/site.ts. -->
<MetaTags
  {title}
  {description}
  {canonical}
  robots={noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large"}
  openGraph={{
    type: ogType,
    url: canonical,
    title,
    description,
    siteName,
    locale: lang === "ar" ? "ar_EG" : "en_US",
    images: [{ url: absoluteImage, alt: siteName ?? title }],
  }}
  twitter={{
    cardType: "summary_large_image",
    title,
    description,
    image: absoluteImage,
    imageAlt: siteName ?? title,
  }}
  additionalMetaTags={[
    { name: "theme-color", content: "#2e2417" },
    { property: "og:image:alt", content: siteName ?? title },
  ]}
/>
{#each jsonLd as schema, i (i)}
  <JsonLd {schema} />
{/each}
