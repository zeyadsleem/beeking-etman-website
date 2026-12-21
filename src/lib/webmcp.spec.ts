import { describe, expect, it, vi } from "vite-plus/test";
import {
  createWebMcpTools,
  registerWebMcpTools,
  resolveModelContext,
  type WebMcpCatalogApi,
} from "./webmcp.ts";

function fakeApi(): WebMcpCatalogApi {
  return {
    suggestions: vi.fn(async ({ q }: { q: string }) => ({
      products: [
        {
          name: `عسل ${q}`,
          slug: "sidr-egyptian",
          categorySlug: "sidr",
          department: "honey" as const,
          image: "/images/sidr.webp",
          minPrice: 380_00,
        },
      ],
      categories: [{ id: "c1", name: "عسل سدر", slug: "sidr" }],
    })),
    categories: vi.fn(async () => ({
      categories: [
        { id: "c1", name: "عسل سدر", slug: "sidr", department: "honey" as const },
        { id: "c2", name: "خلايا", slug: "hives", department: "equipment" as const },
      ],
    })),
    product: vi.fn(async ({ slug }: { slug: string }) =>
      slug === "sidr-egyptian"
        ? {
            product: {
              name: "عسل سدر مصري",
              slug,
              description: "سدر مصري",
              image: "/images/sidr.webp",
              categorySlug: "sidr",
              department: "honey" as const,
              minPriceQirsh: 380_00,
              variants: [
                { id: "v1", name: "500 جرام", priceQirsh: 380_00, stock: 6 },
                { id: "v2", name: "1 ك", priceQirsh: 700_00, stock: 0 },
              ],
            },
          }
        : { product: null },
    ),
  };
}

function toolsWith(navigate = vi.fn()) {
  return createWebMcpTools({
    lang: "ar",
    api: fakeApi(),
    navigate,
    origin: "https://beeking-etman-website.pages.dev",
  });
}

const execOptions = { signal: new AbortController().signal };

describe("WebMCP tools", () => {
  it("exposes exactly the safe tool set (no order/payment tool)", () => {
    expect(toolsWith().map((tool) => tool.name)).toEqual([
      "search_products",
      "list_categories",
      "get_product",
      "navigate_to_cart",
      "navigate_to_checkout",
      "contact_info",
    ]);
  });

  it("search_products returns product URLs and EGP prices", async () => {
    const search = toolsWith()[0];
    const result = (await search.execute({ query: "سدر" }, execOptions)) as {
      products: Record<string, unknown>[];
      categories: unknown[];
    };
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      slug: "sidr-egyptian",
      path: "/honey/sidr/sidr-egyptian",
      url: "https://beeking-etman-website.pages.dev/honey/sidr/sidr-egyptian",
      priceQirsh: 380_00,
      priceEGP: 380,
      currency: "EGP",
    });
    expect(result.categories).toHaveLength(1);
  });

  it("search_products rejects a too-short query without calling the API", async () => {
    let suggestionCalls = 0;
    const api: WebMcpCatalogApi = {
      ...fakeApi(),
      suggestions: async () => {
        suggestionCalls += 1;
        return { products: [], categories: [] };
      },
    };
    const [search] = createWebMcpTools({
      lang: "ar",
      api,
      navigate: vi.fn(),
      origin: "https://example.test",
    });
    const result = (await search.execute({ query: "س" }, execOptions)) as {
      products: unknown[];
    };
    expect(result.products).toEqual([]);
    expect(suggestionCalls).toBe(0);
  });

  it("list_categories returns category URLs per department", async () => {
    const list = toolsWith()[1];
    const result = (await list.execute({}, execOptions)) as {
      categories: Record<string, unknown>[];
    };
    expect(result.categories.map((c) => c.path)).toEqual(["/honey/sidr", "/equipment/hives"]);
  });

  it("get_product returns variants with stock, and found:false for unknown slugs", async () => {
    const get = toolsWith()[2];
    const found = (await get.execute({ slug: "sidr-egyptian" }, execOptions)) as {
      found: boolean;
      product: { variants: Record<string, unknown>[] };
    };
    expect(found.found).toBe(true);
    expect(found.product.variants[0]).toMatchObject({ priceEGP: 380, stock: 6, inStock: true });
    expect(found.product.variants[1]).toMatchObject({ inStock: false });

    const missing = (await get.execute({ slug: "nope" }, execOptions)) as { found: boolean };
    expect(missing.found).toBe(false);
  });

  it("navigation tools only navigate (cart/checkout pages)", async () => {
    const navigate = vi.fn();
    const tools = toolsWith(navigate);
    await tools[3].execute({}, execOptions);
    await tools[4].execute({}, execOptions);
    expect(navigate.mock.calls).toEqual([["/cart"], ["/checkout"]]);
    expect(tools[4].description).toContain("never submits an order");
  });

  it("contact_info returns public store info without inventing phone/email", async () => {
    const contact = toolsWith()[5];
    const result = (await contact.execute({}, execOptions)) as Record<string, unknown>;
    expect(result.name).toContain("مملكة النحل");
    expect(result.aboutUrl).toBe("https://beeking-etman-website.pages.dev/about");
    expect(result).not.toHaveProperty("phone");
    expect(result).not.toHaveProperty("email");
  });
});

describe("WebMCP registration", () => {
  it("prefers document.modelContext and falls back to navigator.modelContext", () => {
    const fromDocument = { registerTool: vi.fn(async () => {}) };
    const fromNavigator = { registerTool: vi.fn(async () => {}) };
    expect(
      resolveModelContext(
        { modelContext: fromDocument as never },
        { modelContext: fromNavigator as never },
      ),
    ).toBe(fromDocument);
    expect(resolveModelContext({}, { modelContext: fromNavigator as never })).toBe(fromNavigator);
    expect(resolveModelContext({}, {})).toBeUndefined();
    expect(resolveModelContext(undefined, undefined)).toBeUndefined();
  });

  it("registers every tool with an AbortSignal and dispose() aborts it", async () => {
    const signals: AbortSignal[] = [];
    const modelContext = {
      registerTool: vi.fn(async (_tool: unknown, options?: { signal?: AbortSignal }) => {
        if (options?.signal) signals.push(options.signal);
      }),
      waitForToolsUntil: vi.fn(),
    };
    const registration = await registerWebMcpTools({
      lang: "en",
      navigate: vi.fn(),
      modelContext: modelContext as never,
      api: fakeApi(),
      origin: "https://example.test",
    });
    expect(registration.registered).toHaveLength(6);
    expect(modelContext.registerTool).toHaveBeenCalledTimes(6);
    expect(modelContext.waitForToolsUntil).toHaveBeenCalledTimes(1);
    expect(signals.every((signal) => !signal.aborted)).toBe(true);
    registration.dispose();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("is a no-op when WebMCP is unsupported", async () => {
    const registration = await registerWebMcpTools({
      lang: "ar",
      navigate: vi.fn(),
      api: fakeApi(),
    });
    // Node test environment has no document/navigator modelContext.
    expect(registration.registered).toEqual([]);
    registration.dispose();
  });

  it("keeps registering other tools when one registration rejects", async () => {
    let calls = 0;
    const modelContext = {
      registerTool: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error("duplicate");
      }),
    };
    const registration = await registerWebMcpTools({
      lang: "ar",
      navigate: vi.fn(),
      modelContext: modelContext as never,
      api: fakeApi(),
      origin: "https://example.test",
    });
    expect(registration.registered).toHaveLength(5);
    expect(registration.registered).not.toContain("search_products");
    registration.dispose();
  });
});
