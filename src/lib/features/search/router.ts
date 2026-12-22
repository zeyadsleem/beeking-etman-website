import { implement } from "@orpc/server";
import {
  getCategories,
  getProductWithVariants,
  getSearchIndex,
  getSearchSuggestions,
} from "#lib/server/store.ts";
import { searchContract } from "./contract";
import type { SearchRpcContext } from "./context";

const os = implement(searchContract).$context<SearchRpcContext>();

function rateLimit(bucket: string) {
  return os.middleware(async ({ next, errors, context }) => {
    if ("TOO_MANY_REQUESTS" in errors) {
      // Read-only catalog: a limiter failure must never kill suggestions.
      const allowed = await context.rateLimiter
        .allow(`${bucket}:${context.clientAddress}`)
        .catch(() => true);
      if (!allowed) throw errors.TOO_MANY_REQUESTS();
    }
    return next();
  });
}

export const searchRouter = os.router({
  suggestions: os.suggestions
    .use(rateLimit("search-suggestions"))
    .handler(async ({ input, context }) => {
      return getSearchSuggestions(context.db, input.q, context.lang);
    }),
  index: os.index.use(rateLimit("search-index")).handler(async ({ context }) => {
    return getSearchIndex(context.db, context.lang);
  }),
  categories: os.categories
    .use(rateLimit("catalog-categories"))
    .handler(async ({ input, context }) => {
      const categories = await getCategories(context.db, context.lang, input.department);
      return { categories };
    }),
  product: os.product.use(rateLimit("catalog-product")).handler(async ({ input, context }) => {
    const product = await getProductWithVariants(context.db, input.slug, context.lang);
    if (!product) return { product: null };
    return {
      product: {
        name: product.name,
        slug: product.slug,
        description: product.description,
        image: product.image,
        categorySlug: product.categorySlug,
        department: product.department,
        minPriceQirsh: product.minPrice,
        variants: product.variants.map((v) => ({
          id: v.id,
          name: v.name,
          priceQirsh: v.price,
          stock: v.stock,
        })),
      },
    };
  }),
});
