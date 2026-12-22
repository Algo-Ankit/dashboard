import type { Page } from "@playwright/test";

export const PREVIEW_URL = "/dashboard/preview";

export const viewports = [
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
] as const;

export const schemes = ["light", "dark"] as const;

export async function openPreview(page: Page): Promise<void> {
  await page.goto(PREVIEW_URL);
  await page.locator("[data-preview-page]").waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export async function blockStorage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
}
