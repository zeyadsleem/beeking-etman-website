<script lang="ts">
  import { formatEGP } from "#lib/currency.ts";
  import { trackSearch } from "#lib/analytics-events.ts";
  import { getDir, t, type Lang } from "#lib/i18n/messages.ts";
  import { productPath } from "#lib/storefront.ts";
  import { searchClient } from "#lib/features/search/client.ts";
  import { createQuery } from "@tanstack/svelte-query";
  import { cachedSearchIndex, filterSearchIndex, prefetchSearchIndex } from "#lib/features/search/local-index.ts";
  import Button from "./Button.svelte";
  import SearchSkeleton from "./SearchSkeleton.svelte";

  interface SuggestionItem {
    value: string;
    label: string;
    image?: string;
    minPrice?: number;
  }

  let {
    lang = "ar",
    placeholder = "ابحث…",
    ariaLabel = "بحث",
    initial = "",
    submitLabel = "",
    inputClass = "",
    class: wrapperClass = "",
    onSearch,
    onSelect,
  }: {
    lang?: Lang;
    placeholder?: string;
    ariaLabel?: string;
    initial?: string;
    submitLabel?: string;
    inputClass?: string;
    class?: string;
    onSearch: (query: string) => void;
    onSelect: (value: string) => void;
  } = $props();

  let query = $state("");
  let open = $state(false);
  let loading = $state(false);
  let items: SuggestionItem[] = $state([]);
  let controller: AbortController | undefined;
  let lastInitial = "";

  // TanStack Query owns fetching/caching the instant-search index (staleTime
  // mirrors the index TTL); the local-index module keeps sessionStorage sync.
  const indexQuery = createQuery(() => ({
    queryKey: ["search-index"],
    queryFn: () => prefetchSearchIndex(),
    staleTime: 2 * 60_000,
  }));

  $effect(() => {
    const idle = window.requestIdleCallback?.(() => void prefetchSearchIndex().catch(() => undefined), { timeout: 1500 });
    const timer = idle === undefined ? setTimeout(() => void prefetchSearchIndex().catch(() => undefined), 300) : undefined;
    return () => { if (idle !== undefined) window.cancelIdleCallback?.(idle); if (timer) clearTimeout(timer); };
  });

  $effect.pre(() => {
    if (initial !== lastInitial) {
      lastInitial = initial;
      query = initial;
    }
  });

  function onInput(event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value;
    query = value;
    controller?.abort();
    const q = value.trim();
    if (q.length < 2) {
      items = [];
      loading = false;
      open = false;
      return;
    }
    open = true;
    const index = indexQuery.data ?? cachedSearchIndex();
    if (index) {
      // Instant local filtering — no network, no debounce.
      const data = filterSearchIndex(index, q);
      items = toItems(data);
      loading = false;
      return;
    }
    loading = true;
    void prefetchSearchIndex().then(() => {
      if (query.trim() === q) onInput({ currentTarget: { value: q } } as unknown as Event);
    }).catch(() => void fetchSuggestions(q));
  }

  function toItems(data: Awaited<ReturnType<typeof searchClient.suggestions>>): SuggestionItem[] {
    return [
      ...data.categories.map((c) => ({ value: `/${c.department}/${c.slug}`, label: c.name })),
      ...data.products.map((p) => ({ value: productPath(p), label: p.name, image: p.image, minPrice: p.minPrice })),
    ];
  }

  async function fetchSuggestions(q: string) {
    const request = new AbortController();
    controller = request;
    try {
      const data = await searchClient.suggestions({ q }, { signal: request.signal });
      if (query.trim() !== q) return;
      items = toItems(data);
      open = true;
    } catch (err) {
      console.error("search suggestions failed", err);
      if ((err as Error).name !== "AbortError") items = [];
    } finally {
      if (controller === request) loading = false;
    }
  }

  function select(value: string) {
    query = "";
    items = [];
    open = false;
    onSelect(value);
  }

  function onClear() {
    query = "";
    items = [];
    open = false;
  }

  function submit() {
    const q = query.trim();
    controller?.abort();
    const resultCount = items.length;
    query = "";
    items = [];
    open = false;
    trackSearch(q, resultCount);
    onSearch(q);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") open = false;
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submit();
  }
</script>

<div class={wrapperClass} role="search">
  <div class={submitLabel ? "flex items-center gap-2" : ""}>
    <div class="relative min-w-0 flex-1">
      <svg
        class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-cocoa-400"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" />
        <path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
      <input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls="search-suggestions"
        autocomplete="off"
        class={`field rounded-full ps-10 ${inputClass}`}
        {placeholder}
        aria-label={ariaLabel}
        value={query}
        oninput={onInput}
        onkeydown={onKeydown}
        onfocus={() => {
          void prefetchSearchIndex().catch(() => undefined);
          if (items.length) open = true;
        }}
        onblur={() => setTimeout(() => (open = false), 150)}
      />
      {#if open}
        <div
          id="search-suggestions"
          role="listbox"
          dir={getDir(lang)}
          class="absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-cocoa-200 bg-parchment p-1.5 shadow-warm-lg"
        >
          {#if loading}
            <SearchSkeleton />
          {:else if items.length === 0}
            <p class="px-4 py-3 text-sm text-cocoa-500">{t(lang, "search.noMatches")}</p>
          {:else}
            {#each items as item (item.value)}
              <button
                type="button"
                role="option"
                aria-selected="false"
                class="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-start outline-none hover:bg-honey-50"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => select(item.value)}
              >
                {#if item.image}
                  <img src={item.image} alt="" class="h-9 w-9 shrink-0 rounded-lg object-cover" loading="lazy" />
                {/if}
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-semibold text-cocoa-800">{item.label}</span>
                  {#if item.minPrice !== undefined}
                    <span class="block text-xs text-cocoa-400">
                      {t(lang, "search.from")} {formatEGP(item.minPrice, lang)}
                    </span>
                  {/if}
                </span>
              </button>
            {/each}
          {/if}
        </div>
      {/if}
      {#if query}
        <button
          type="button"
          class="absolute end-3 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-full text-cocoa-400 transition hover:bg-cocoa-100 hover:text-cocoa-700"
          onclick={onClear}
          aria-label={t(lang, "search.clear")}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    </div>
    {#if submitLabel}
      <Button variant="primary" type="button" onclick={submit} class="shrink-0 px-5 py-2.5 text-sm">
        {submitLabel}
      </Button>
    {/if}
  </div>
</div>
