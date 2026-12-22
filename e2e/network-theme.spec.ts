import { expect, test } from "@playwright/test";
import { blockStorage, openPreview, PREVIEW_URL } from "./helpers.js";

test.describe("network", () => {
  test("makes no request to another site and breaks no security rule", async ({
    page,
    baseURL,
  }) => {
    const hosts = new Set<string>();
    const problems: string[] = [];
    page.on("request", (request) => hosts.add(new URL(request.url()).host));
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await openPreview(page);
    await page.getByRole("radio", { name: "Dark" }).check();
    await page.waitForLoadState("networkidle");
    expect([...hosts]).toEqual([new URL(baseURL ?? "").host]);
    expect(problems).toEqual([]);
  });

  test("answers with a strict content security policy", async ({ request }) => {
    const response = await request.get(PREVIEW_URL);
    expect(response.headers()["content-security-policy"]).toContain("script-src 'self'");
    expect(response.headers()["content-security-policy"]).not.toContain("unsafe");
  });

  test("downloads only the fabric of the active theme, in one format", async ({ page }) => {
    const fabric: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("fabric-")) fabric.push(request.url());
    });
    await page.emulateMedia({ colorScheme: "light" });
    await openPreview(page);
    await page.waitForLoadState("networkidle");
    expect(fabric).toHaveLength(1);
    expect(fabric[0]).toContain("fabric-light");
    expect(fabric[0]).toMatch(/\.avif$/);
    await page.getByRole("radio", { name: "Dark" }).check();
    await page.waitForLoadState("networkidle");
    expect(fabric).toHaveLength(2);
    expect(fabric[1]).toContain("fabric-dark");
  });
});

test.describe("theme", () => {
  test.use({ colorScheme: "light" });

  test("remembers a choice across reloads", async ({ page }) => {
    await openPreview(page);
    await page.getByRole("radio", { name: "Dark" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    await page.getByRole("radio", { name: "Device" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("follows the device while on Device", async ({ page }) => {
    await openPreview(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("is set before the app starts, so there is no flash", async ({ page }) => {
    await page.route("**/assets/*.js", (route) => route.abort());
    await page.addInitScript(() => {
      window.localStorage.setItem("persai-dashboard-theme", "dark");
    });
    await page.goto(PREVIEW_URL);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const background = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    expect(background).toBe("rgb(13, 20, 21)");
  });

  test("has a readable background before the fabric photo arrives", async ({ page }) => {
    await page.route("**/assets/fabric-*", (route) => route.abort());
    await openPreview(page);
    const colour = await page.evaluate(
      () => getComputedStyle(document.querySelector(".fabric") as Element).backgroundColor,
    );
    expect(colour).toBe("rgb(232, 237, 235)");
  });

  test("still works when storage is blocked", async ({ page }) => {
    await blockStorage(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openPreview(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByRole("radio", { name: "Dark" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(errors).toEqual([]);
  });
});
