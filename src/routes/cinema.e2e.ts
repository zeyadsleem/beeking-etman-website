import { expect, test } from "@playwright/test";

test.use({ locale: "ar-EG" });

// The homepage opens with a simple static hero (the old 360svh 3D cinema was
// removed): brand headline, two shop links and generated apiary imagery.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`simple hero at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "مملكة النحل عتمان الأصلي" })).toBeVisible();
    await expect(
      page.locator(".hero").getByRole("link", { name: "متجر العسل", exact: true }),
    ).toHaveAttribute("href", "/honey");
    await expect(
      page.locator(".hero").getByRole("link", { name: "متجر أدوات النحالين", exact: true }),
    ).toHaveAttribute("href", "/equipment");
    await expect(page.locator(".hero-main")).toBeVisible();
    await expect(page.getByRole("button", { name: "إيقاف الحركة" })).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test("light theme is the default and dark is opt-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.addInitScript(() => localStorage.setItem("beeking-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "مملكة النحل عتمان الأصلي" })).toBeVisible();
});

test("hero headline follows the selected language", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "مملكة النحل عتمان الأصلي" })).toBeVisible();

  await page.request.post("/api/lang?lang=en", {
    headers: { origin: `http://localhost:${process.env.E2E_PORT ?? 4173}` },
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Kingdom of Honey — Etman Original" }),
  ).toBeVisible();
});
