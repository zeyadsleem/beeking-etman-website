<script lang="ts">
  import { onMount } from "svelte";
  import { afterNavigate, beforeNavigate, goto, onNavigate } from "$app/navigation";
  import { registerWebMcpTools } from "#lib/webmcp.ts";
  import { page } from "$app/state";
  import { getDir, t } from "#lib/i18n/messages.ts";
  import { initPostHog, setPersonProperties, getPostHog } from "#lib/analytics.ts";
  import { posthogKey } from "#lib/site.ts";
  import "./layout.css";
  // Critical font subsets preloaded per language so first paint already uses
  // the webfont (swap + metric fallback covers the rest, no CLS). URLs are
  // the same hashed assets Fontsource's @font-face rules reference.
  import cairoArabic from "@fontsource-variable/cairo/files/cairo-arabic-wght-normal.woff2?url";
  import cairoLatin from "@fontsource-variable/cairo/files/cairo-latin-wght-normal.woff2?url";
  import plexArabic400 from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url";
  import plexArabic700 from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2?url";
  import plexLatin400 from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff2?url";
  import plexLatin700 from "@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff2?url";
  import amiriArabic700 from "@fontsource/amiri/files/amiri-arabic-700-normal.woff2?url";
  import Header from "#lib/components/Header.svelte";
  import Footer from "#lib/components/Footer.svelte";
  import CartDrawer from "#lib/components/CartDrawer.svelte";
  import ScrollToTop from "#lib/components/ScrollToTop.svelte";
  import TopProgressBar from "#lib/components/TopProgressBar.svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Toaster } from "svelte-sonner";
  import type { LayoutData } from "./$types";

  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } },
  });

  let { children, data }: { children: import("svelte").Snippet; data: LayoutData } = $props();

  const isAdminRoute = $derived(
    page.url.pathname === "/admin" || page.url.pathname.startsWith("/admin/"),
  );

  $effect(() => {
    document.documentElement.lang = data.lang;
    document.documentElement.dir = getDir(data.lang);
    // E2E hook: signals that hydration finished and the router is attached.
    (window as unknown as { __appReady?: boolean }).__appReady = true;

    // Initialise PostHog (no-op if key is missing).
    void initPostHog(posthogKey()).then(() => {
      setPersonProperties({ lang: data.lang });
    });
  });

  onMount(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js");
  });

  // WebMCP: expose safe read-only/navigation storefront tools to browser
  // agents (no order submission or payment). No-op where unsupported;
  // re-registers on language change and unregisters on admin routes.
  $effect(() => {
    if (isAdminRoute) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void registerWebMcpTools({ lang: data.lang, navigate: (path) => goto(path) }).then(
      (registration) => {
        if (cancelled) registration.dispose();
        else dispose = registration.dispose;
      },
    );
    return () => {
      cancelled = true;
      dispose?.();
    };
  });

  // Track client-side navigations as pageviews for SPA routing.
  let fallbackEnter = false;
  afterNavigate((navigation) => {
    const ph = getPostHog();
    if (ph) {
      ph.capture("$pageview");
    }
    // No View Transitions support: replay the same page-in on <main> so the
    // navigation still animates instead of snapping (skipped on first load
    // and under prefers-reduced-motion, where fallbackEnter stays false).
    if (fallbackEnter && navigation.type !== "enter") {
      fallbackEnter = false;
      const main = document.getElementById("main-content");
      if (main) {
        main.classList.remove("page-enter");
        void main.offsetWidth; // restart the animation
        main.classList.add("page-enter");
        main.addEventListener("animationend", () => main.classList.remove("page-enter"), {
          once: true,
        });
      }
    }
  });

  // Same-page anchor clicks (same origin/path/search, no hash) are true
  // no-ops: preventDefault at the click level. Cancelling inside
  // beforeNavigate is not an option — a cancelled link-click navigation falls
  // through to the browser's native navigation, causing a full page reload.
  function onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target.closest("a") : null;
    if (!target) return;
    const url = new URL(target.href, location.href);
    if (
      url.origin === location.origin &&
      url.pathname === location.pathname &&
      url.search === location.search &&
      !url.hash &&
      !location.hash
    ) {
      event.preventDefault();
    }
  }

  // Prevent images from opening in a new tab (right-click / long-press) or
  // being dragged (desktop + mobile). Scoped to <img> only so nav/UI menus stay intact.
  function onContextMenu(event: MouseEvent) {
    if (event.target instanceof HTMLImageElement) event.preventDefault();
  }
  function onDragStart(event: DragEvent) {
    if (event.target instanceof HTMLImageElement) event.preventDefault();
  }

  beforeNavigate(() => {
    // Entrance animations only play on the initial full page load; on
    // client-side navigations the view transition already handles the fade.
    document.documentElement.classList.add("has-nav");
  });

  onNavigate((navigation) => {
    // Direction for the page transition (see layout.css): deeper = forward,
    // shallower = back, same depth = lateral, same path (filters/search/
    // pagination) or admin = plain fade. CSS mirrors the drift for RTL.
    const fromPath = navigation.from?.url.pathname ?? "";
    const toPath = navigation.to?.url.pathname ?? "";
    const depth = (path: string) => path.split("/").filter(Boolean).length;
    const isAdmin = toPath === "/admin" || toPath.startsWith("/admin/");
    document.documentElement.dataset.vtScope = isAdmin ? "admin" : "storefront";
    document.documentElement.dataset.vtDirection =
      isAdmin || fromPath === toPath
        ? "fade"
        : depth(toPath) > depth(fromPath)
          ? "forward"
          : depth(toPath) < depth(fromPath)
            ? "back"
            : "lateral";
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!document.startViewTransition) {
      fallbackEnter = true;
      return;
    }
    (window as any).__vtCalls = ((window as any).__vtCalls ?? 0) + 1;
    return new Promise((resolve, reject) => {
      try {
        const vt = document.startViewTransition(async () => {
          try {
            resolve();
            await navigation.complete;
          } catch (e) {
            (window as any).__vtNavCompleteRej = ((window as any).__vtNavCompleteRej ?? 0) + 1;
          }
        });
        vt.finished.catch(() => {
          (window as any).__vtFinishedRej = ((window as any).__vtFinishedRej ?? 0) + 1;
        });
      } catch (e) {
        (window as any).__vtSyncThrow = `${e}`;
        reject(e);
      }
    });
  });
</script>

<svelte:window onclickcapture={onClick} oncontextmenu={onContextMenu} ondragstart={onDragStart} />
<svelte:head>
  {#each data.lang === "ar" ? [cairoArabic, plexArabic400, plexArabic700, amiriArabic700] : [cairoLatin, plexLatin400, plexLatin700] as fontUrl (fontUrl)}
    <link rel="preload" href={fontUrl} as="font" type="font/woff2" crossorigin="anonymous" />
  {/each}
  <link rel="icon" href="/images/logo.png" type="image/png" />
  <title>{t(data.lang, "brand.tagline")}</title>
</svelte:head>

<QueryClientProvider client={queryClient}>
<Toaster dir={getDir(data.lang)} position="bottom-center" richColors closeButton />
<div class="{isAdminRoute ? 'min-h-screen' : 'storefront-shell flex min-h-screen flex-col'}">
  <TopProgressBar />
  {#if isAdminRoute}
    {@render children()}
  {:else}
    <a href="#main-content" class="skip-link">{data.lang === "ar" ? "انتقل إلى المحتوى" : "Skip to content"}</a>
    <Header user={data.user} lang={data.lang} />
    <main id="main-content" tabindex="-1" class="storefront mx-auto w-full flex-1 {page.url.pathname === "/" ? "" : "max-w-7xl px-4"}">
      {@render children()}
    </main>
    <Footer lang={data.lang} />
  {/if}
  <CartDrawer lang={data.lang} />
  <ScrollToTop lang={data.lang} />
</div>
</QueryClientProvider>
