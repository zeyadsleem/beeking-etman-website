import { searchClient } from "./client";

export interface SearchIndex {
  products: {
    name: string;
    slug: string;
    categorySlug: string;
    department: "honey" | "equipment";
    image: string;
    minPrice: number;
  }[];
  categories: { id: string; name: string; slug: string; department: "honey" | "equipment" }[];
}

const KEY = "beeking-search-index-v1";
const TTL = 2 * 60_000;
let cached: SearchIndex | undefined;
let pending: Promise<SearchIndex> | undefined;

export function normalizeSearchText(input: string): string {
  return input
    .replace(/[\u064B-\u0655\u0640\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((token) => {
      for (const prefix of ["وال", "بال", "كال", "فال", "ال"]) {
        if (token.startsWith(prefix) && token.length > prefix.length + 1)
          return token.slice(prefix.length);
      }
      return token;
    })
    .join(" ");
}

export function filterSearchIndex(index: SearchIndex, query: string): SearchIndex {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  const matches = (name: string) => {
    const haystack = normalizeSearchText(name);
    return tokens.every((token) => haystack.includes(token));
  };
  return {
    categories: index.categories.filter((c) => matches(c.name)).slice(0, 3),
    products: index.products.filter((p) => matches(p.name)).slice(0, 6),
  };
}

function readSession(): SearchIndex | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { at: number; index: SearchIndex };
    return Date.now() - parsed.at < TTL ? parsed.index : undefined;
  } catch {
    return undefined;
  }
}

export function prefetchSearchIndex(): Promise<SearchIndex> {
  if (cached) return Promise.resolve(cached);
  cached = readSession();
  if (cached) {
    // Revalidate in background so prices/names never stay stale beyond the TTL.
    void refresh().catch(() => undefined);
    return Promise.resolve(cached);
  }
  return refresh();
}

function refresh(): Promise<SearchIndex> {
  pending ??= searchClient
    .index({})
    .then((index) => {
      cached = index;
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), index }));
      } catch {
        /* private mode */
      }
      return index;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export function cachedSearchIndex(): SearchIndex | undefined {
  cached ??= readSession();
  return cached;
}
