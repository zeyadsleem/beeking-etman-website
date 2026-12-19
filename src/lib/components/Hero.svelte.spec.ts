import { page } from "vite-plus/test/browser";
import { describe, expect, it } from "vite-plus/test";
import { render } from "vitest-browser-svelte";
import Hero from "./Hero.svelte";

describe("simple storefront hero", () => {
  it("shows the Arabic brand, both shop links and no motion controls", async () => {
    render(Hero, { lang: "ar", productCount: 192 });
    await expect
      .element(page.getByRole("heading", { name: "مملكة النحل عتمان الأصلي" }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "متجر العسل", exact: true }))
      .toHaveAttribute("href", "/honey");
    await expect
      .element(page.getByRole("link", { name: "متجر أدوات النحالين", exact: true }))
      .toHaveAttribute("href", "/equipment");
    await expect
      .element(page.getByRole("button", { name: "إيقاف الحركة" }))
      .not.toBeInTheDocument();
  });

  it("shows the English brand and both shop links", async () => {
    render(Hero, { lang: "en", productCount: 192 });
    await expect
      .element(page.getByRole("heading", { name: "Kingdom of Honey — Etman Original" }))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "Honey Store", exact: true }))
      .toHaveAttribute("href", "/honey");
    await expect
      .element(page.getByRole("link", { name: "Beekeeping Tools", exact: true }))
      .toHaveAttribute("href", "/equipment");
    await expect
      .element(page.getByRole("button", { name: "Pause animation" }))
      .not.toBeInTheDocument();
  });
});
