import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openPreview, schemes, viewports } from "./helpers.js";

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`preview at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test.beforeEach(async ({ page }) => {
        await openPreview(page);
      });

      test("follows the device theme", async ({ page }) => {
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        await expect(page.locator("html")).toHaveAttribute("data-theme-preference", "device");
      });

      test("has no accessibility violations, colour contrast included", async ({ page }) => {
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
      });

      test("has no sideways page scroll and long words stay inside their card", async ({
        page,
      }) => {
        const metrics = await page.evaluate(() => {
          const card = document.querySelector<HTMLElement>("[data-testid='nested-card']");
          const word = document.querySelector<HTMLElement>("[data-testid='long-word']");
          if (!card || !word) throw new Error("Missing long word card");
          return {
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            wordRight: word.getBoundingClientRect().right,
            cardRight: card.getBoundingClientRect().right,
          };
        });
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
        expect(metrics.wordRight).toBeLessThanOrEqual(metrics.cardRight);
      });

      test("shows no text under 13px", async ({ page }) => {
        const small = await page.evaluate(() => {
          const found: string[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const parent = node.parentElement;
            if (!parent || !node.textContent?.trim()) continue;
            const size = Number.parseFloat(getComputedStyle(parent).fontSize);
            if (size < 13) found.push(`${node.textContent.trim()}: ${String(size)}px`);
          }
          return found;
        });
        expect(small).toEqual([]);
      });

      test("cards are glass with corners as round as a 24px circle and nested cards are flat", async ({
        page,
      }) => {
        const styles = await page.evaluate(() => {
          const read = (selector: string) => {
            const element = document.querySelector(selector);
            if (!element) throw new Error(`Missing ${selector}`);
            const style = getComputedStyle(element);
            return {
              radius: style.borderTopLeftRadius,
              blur: style.backdropFilter,
              background: style.backgroundColor,
              shadow: style.boxShadow,
              squircle: style.getPropertyValue("corner-shape"),
            };
          };
          return {
            card: read("main section.card"),
            nested: read("[data-testid='nested-card']"),
            squircleSupported: CSS.supports("corner-shape", "squircle"),
          };
        });
        expect(styles.card.radius).toBe(styles.squircleSupported ? "40px" : "24px");
        expect(styles.card.blur).toContain("blur(30px)");
        expect(styles.card.background).toMatch(/rgba\(/);
        if (styles.squircleSupported)
          expect(styles.card.squircle).toMatch(/^(squircle|superellipse\(2\))$/);
        expect(styles.nested.blur).toBe("none");
        expect(styles.nested.background).not.toMatch(/rgba\(/);
        expect(styles.nested.shadow).toBe("none");
      });

      test("saves a screenshot", async ({ page }) => {
        await page.screenshot({
          path: `test-results/screenshots/ui-01/preview-${viewport.name}-${scheme}.png`,
          fullPage: false,
        });
      });
    });
  }
}
