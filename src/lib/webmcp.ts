/**
 * WebMCP tools for the storefront (مملكة النحل — Kingdom of Honey).
 *
 * Registers safe, read-only / navigation-only tools with
 * `document.modelContext.registerTool(tool, { signal })` when the browser
 * supports WebMCP, falling back to the older `navigator.modelContext`
 * surface. In browsers without either, registration is a no-op and the
 * store behaves exactly as before.
 *
 * Safety boundary: no tool here submits an order, starts a payment, or
 * mutates cart/account state. `navigate_to_checkout` only opens the
 * checkout page so the shopper can review and confirm manually.
 *
 * Catalog data comes from the existing public oRPC catalog procedures
 * (`#lib/features/search/client.ts`), which read the live D1 catalog —
 * the same data behind header search and the product pages.
 */
import { formatEGP } from "#lib/currency.ts";
import { searchClient } from "#lib/features/search/client.ts";
import { t, type Lang } from "#lib/i18n/messages.ts";
import { siteOrigin } from "#lib/site.ts";
import { categoryPath, productPath, type StoreDepartment } from "#lib/storefront.ts";

export interface WebMcpCatalogApi {
  suggestions(input: { q: string }): Promise<{
    products: {
      name: string;
      slug: string;
      categorySlug: string;
      department: StoreDepartment;
      image: string;
      minPrice: number;
    }[];
    categories: { id: string; name: string; slug: string }[];
  }>;
  categories(input: { department?: StoreDepartment }): Promise<{
    categories: { id: string; name: string; slug: string; department: StoreDepartment }[];
  }>;
  product(input: { slug: string }): Promise<{
    product: {
      name: string;
      slug: string;
      description: string;
      image: string;
      categorySlug: string;
      department: StoreDepartment;
      minPriceQirsh: number;
      variants: { id: string; name: string; priceQirsh: number; stock: number }[];
    } | null;
  }>;
}

export interface WebMcpDeps {
  lang: Lang;
  api: WebMcpCatalogApi;
  navigate: (path: string) => void | Promise<void>;
  origin: string;
}

const SEARCH_MAX_RESULTS = 6;

function asRecord(input: unknown): Record<string, unknown> {
  return input !== null && typeof input === "object" ? (input as Record<string, unknown>) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function priceFields(priceQirsh: number, lang: Lang) {
  return {
    priceQirsh,
    priceEGP: priceQirsh / 100,
    priceFormatted: formatEGP(priceQirsh, lang),
    currency: "EGP",
  };
}

export function createWebMcpTools(deps: WebMcpDeps): WebMCP.ModelContextTool[] {
  const { lang, api, navigate, origin } = deps;
  const absolute = (path: string) => `${origin.replace(/\/+$/, "")}${path}`;

  return [
    {
      name: "search_products",
      title: lang === "ar" ? "ابحث عن منتجات" : "Search products",
      description:
        "Search the Kingdom of Honey (مملكة النحل) catalog by name or keyword, in Arabic or English. " +
        "Returns matching products with their page URL and starting price in EGP, plus matching categories. " +
        "Use get_product with a returned slug for full details and variants.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            minLength: 2,
            maxLength: 100,
            description: "Search text, e.g. 'عسل سدر' or 'sidr honey'.",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: SEARCH_MAX_RESULTS,
            description: "Maximum products to return (default 6).",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          products: { type: "array", items: { type: "object" } },
          categories: { type: "array", items: { type: "object" } },
        },
        required: ["query", "products", "categories"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const record = asRecord(input);
        const query = asString(record.query);
        if (query.length < 2) {
          return {
            query,
            products: [],
            categories: [],
            note: "Query must be at least 2 characters.",
          };
        }
        const rawLimit =
          typeof record.limit === "number" ? Math.trunc(record.limit) : SEARCH_MAX_RESULTS;
        const limit = Math.min(Math.max(rawLimit, 1), SEARCH_MAX_RESULTS);
        const data = await api.suggestions({ q: query.slice(0, 100) });
        return {
          query,
          products: data.products.slice(0, limit).map((p) => {
            const path = productPath(p);
            return {
              name: p.name,
              slug: p.slug,
              department: p.department,
              categorySlug: p.categorySlug,
              path,
              url: absolute(path),
              image: p.image,
              ...priceFields(p.minPrice, lang),
            };
          }),
          categories: data.categories.map((c) => ({ name: c.name, slug: c.slug })),
        };
      },
    },
    {
      name: "list_categories",
      title: lang === "ar" ? "أقسام المتجر" : "List categories",
      description:
        "List the store's top-level categories (أقسام المتجر) with their page URLs. " +
        "Optionally filter by department: 'honey' (عسل ومنتجات الخلية) or 'equipment' (معدات المنحل).",
      inputSchema: {
        type: "object",
        properties: {
          department: {
            type: "string",
            enum: ["honey", "equipment"],
            description: "Optional department filter.",
          },
        },
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          categories: { type: "array", items: { type: "object" } },
        },
        required: ["categories"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const department = asString(asRecord(input).department);
        const filter =
          department === "honey" || department === "equipment" ? department : undefined;
        const data = await api.categories(filter ? { department: filter } : {});
        return {
          categories: data.categories.map((c) => {
            const path = categoryPath(c.department, c.slug);
            return {
              name: c.name,
              slug: c.slug,
              department: c.department,
              path,
              url: absolute(path),
            };
          }),
        };
      },
    },
    {
      name: "get_product",
      title: lang === "ar" ? "تفاصيل منتج" : "Get product details",
      description:
        "Get full details for one product by its slug (from search_products): description, " +
        "page URL, and every variant with its price in EGP and current stock.",
      inputSchema: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "Product slug, e.g. the slug returned by search_products.",
          },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: {
          found: { type: "boolean" },
          product: { type: ["object", "null"] },
        },
        required: ["found", "product"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const slug = asString(asRecord(input).slug);
        if (!slug) return { found: false, product: null, note: "A product slug is required." };
        const { product } = await api.product({ slug: slug.slice(0, 200) });
        if (!product) return { found: false, product: null };
        const path = productPath(product);
        return {
          found: true,
          product: {
            name: product.name,
            slug: product.slug,
            description: product.description,
            department: product.department,
            categorySlug: product.categorySlug,
            path,
            url: absolute(path),
            image: product.image,
            ...priceFields(product.minPriceQirsh, lang),
            variants: product.variants.map((v) => ({
              id: v.id,
              name: v.name,
              ...priceFields(v.priceQirsh, lang),
              stock: v.stock,
              inStock: v.stock > 0,
            })),
          },
        };
      },
    },
    {
      name: "navigate_to_cart",
      title: lang === "ar" ? "افتح سلة التسوق" : "Open the cart",
      description:
        "Navigate the current tab to the shopping cart page (/cart) so the shopper can review " +
        "their items. Does not change the cart.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { navigatedTo: { type: "string" } },
        required: ["navigatedTo"],
      },
      annotations: { readOnlyHint: false, consequentialHint: false },
      execute: async () => {
        await navigate("/cart");
        return { navigatedTo: "/cart", url: absolute("/cart") };
      },
    },
    {
      name: "navigate_to_checkout",
      title: lang === "ar" ? "افتح صفحة إتمام الطلب" : "Open checkout",
      description:
        "Navigate the current tab to the checkout page (/checkout) only. This never submits an " +
        "order and never starts a payment — the shopper reviews the form and confirms manually.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: { navigatedTo: { type: "string" } },
        required: ["navigatedTo"],
      },
      annotations: { readOnlyHint: false, consequentialHint: false },
      execute: async () => {
        await navigate("/checkout");
        return { navigatedTo: "/checkout", url: absolute("/checkout") };
      },
    },
    {
      name: "contact_info",
      title: lang === "ar" ? "معلومات التواصل" : "Contact information",
      description:
        "Get the store's public contact/about information: name, where the apiaries are, " +
        "and the about page URL. The site publishes no public phone or email address.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      outputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          about: { type: "string" },
          url: { type: "string" },
          aboutUrl: { type: "string" },
        },
        required: ["name", "about", "url", "aboutUrl"],
      },
      annotations: { readOnlyHint: true },
      execute: async () => ({
        name: t(lang, "brand.tagline"),
        about: t(lang, "footer.contactBody"),
        url: absolute("/"),
        aboutUrl: absolute("/about"),
        honeyUrl: absolute("/honey"),
        equipmentUrl: absolute("/equipment"),
        note:
          lang === "ar"
            ? "لا يوجد رقم هاتف أو بريد إلكتروني منشور على الموقع؛ صفحة «من نحن» هي قناة التواصل العامة."
            : "No public phone number or email is published on the site; the About page is the public contact channel.",
      }),
    },
  ];
}

/**
 * Resolve the WebMCP model context: the current `document.modelContext`
 * surface first, then the deprecated `navigator.modelContext` fallback.
 * Returns undefined when WebMCP is unsupported.
 */
export function resolveModelContext(
  doc: { modelContext?: WebMCP.ModelContext } | undefined = typeof document !== "undefined"
    ? document
    : undefined,
  nav: { modelContext?: WebMCP.ModelContext } | undefined = typeof navigator !== "undefined"
    ? (navigator as { modelContext?: WebMCP.ModelContext })
    : undefined,
): WebMCP.ModelContext | undefined {
  for (const candidate of [doc?.modelContext, nav?.modelContext]) {
    if (candidate && typeof candidate.registerTool === "function") return candidate;
  }
  return undefined;
}

let activeController: AbortController | undefined;

export interface RegisterWebMcpOptions {
  lang: Lang;
  navigate: (path: string) => void | Promise<void>;
  /** Injectable for tests; defaults to the document/navigator surfaces. */
  modelContext?: WebMCP.ModelContext;
  api?: WebMcpCatalogApi;
  origin?: string;
}

export interface WebMcpRegistration {
  /** Names of tools the browser accepted. Empty when WebMCP is unsupported. */
  registered: string[];
  /** Unregister every tool from this registration (aborts its signal). */
  dispose: () => void;
}

/**
 * Register the storefront WebMCP tools. Feature-detects support, registers
 * each tool with an AbortSignal so `dispose()` (or a newer registration)
 * unregisters them, and never throws into page code.
 */
export async function registerWebMcpTools(
  options: RegisterWebMcpOptions,
): Promise<WebMcpRegistration> {
  const controller = new AbortController();
  const dispose = () => {
    controller.abort();
    if (activeController === controller) activeController = undefined;
  };

  const modelContext = options.modelContext ?? resolveModelContext();
  if (!modelContext) return { registered: [], dispose };

  // A newer registration (e.g. language switch) replaces the previous one.
  activeController?.abort();
  activeController = controller;

  const origin =
    options.origin ?? (typeof location !== "undefined" ? location.origin : siteOrigin());
  const tools = createWebMcpTools({
    lang: options.lang,
    api: options.api ?? searchClient,
    navigate: options.navigate,
    origin,
  });

  const registration = Promise.allSettled(
    tools.map((tool) => modelContext.registerTool(tool, { signal: controller.signal })),
  );
  // Tell browser agents to wait until registration settles, when supported.
  try {
    if (typeof modelContext.waitForToolsUntil === "function") {
      modelContext.waitForToolsUntil(registration);
    }
  } catch {
    // Older surfaces may reject waitForToolsUntil; tools still register.
  }

  const results = await registration;
  const registered = tools
    .filter((_, index) => results[index]?.status === "fulfilled")
    .map((tool) => tool.name);
  return { registered, dispose };
}
