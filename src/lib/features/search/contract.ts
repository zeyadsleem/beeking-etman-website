import { oc } from "@orpc/contract";
import { z } from "zod";

export const departmentSchema = z.enum(["honey", "equipment"]);

export const searchSuggestionProductSchema = z.object({
  name: z.string(),
  slug: z.string(),
  categorySlug: z.string(),
  department: departmentSchema,
  image: z.string(),
  minPrice: z.number(),
});

export const searchSuggestionCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  department: departmentSchema,
});

export const searchSuggestionsInputSchema = z.object({
  q: z.string().min(2).max(100),
});

export const searchSuggestionsOutputSchema = z.object({
  products: z.array(searchSuggestionProductSchema),
  categories: z.array(searchSuggestionCategorySchema),
});

export const catalogCategoriesInputSchema = z.object({
  department: departmentSchema.optional(),
});

export const catalogCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  department: departmentSchema,
});

export const catalogCategoriesOutputSchema = z.object({
  categories: z.array(catalogCategorySchema),
});

export const catalogProductInputSchema = z.object({
  slug: z.string().min(1).max(200),
});

export const catalogProductVariantSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Price in qirsh (1 EGP = 100 qirsh), as stored in the catalog. */
  priceQirsh: z.number(),
  stock: z.number(),
});

export const catalogProductSchema = z.object({
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  image: z.string(),
  categorySlug: z.string(),
  department: departmentSchema,
  /** Lowest variant price in qirsh (1 EGP = 100 qirsh). */
  minPriceQirsh: z.number(),
  variants: z.array(catalogProductVariantSchema),
});

export const catalogProductOutputSchema = z.object({
  product: catalogProductSchema.nullable(),
});

/**
 * Public, read-only catalog RPC. `suggestions` powers the header search;
 * `categories` and `product` expose the same live catalog data to the
 * WebMCP tools registered in `#lib/webmcp.ts`. No procedure here mutates
 * state, places orders, or touches payment.
 */
export const searchContract = oc
  .errors({
    TOO_MANY_REQUESTS: {},
  })
  .router({
    suggestions: oc.input(searchSuggestionsInputSchema).output(searchSuggestionsOutputSchema),
    index: oc.input(z.object({})).output(searchSuggestionsOutputSchema),
    categories: oc.input(catalogCategoriesInputSchema).output(catalogCategoriesOutputSchema),
    product: oc.input(catalogProductInputSchema).output(catalogProductOutputSchema),
  });
