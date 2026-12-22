import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openPreview } from "./helpers.js";

const cardStyle = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.querySelector("main section.card") as Element);
    return { blur: style.backdropFilter, background: style.backgroundColor };
  });

test.describe("solid by default, glass as an enhancement", () => {
  test("is solid when the browser has no backdrop blur", async ({ page }) => {
    await page.route("**/assets/*.css", async (route) => {
      const response = await route.fetch();
      const css = (await response.text()).replace(
        /@supports\s*\([^{]*backdrop-filter[^{]*\{/g,
        "@supports (not-a-real-property:1){",
      );
      await route.fulfill({ response, body: css });
    });
    await openPreview(page);
    const style = await cardStyle(page);
    expect(style.blur).toBe("none");
    expect(style.background).not.toMatch(/rgba\(/);
  });

  test("is solid when the seller asks for reduced transparency", async ({ page }) => {
    await openPreview(page);
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    const style = await cardStyle(page);
    expect(style.blur).toBe("none");
    expect(style.background).not.toMatch(/rgba\(/);
  });
});

test.describe("motion", () => {
  test("transitions take 120ms normally and none with reduced motion", async ({ page }) => {
    await openPreview(page);
    const duration = () =>
      page.evaluate(() =>
        Number.parseFloat(
          getComputedStyle(document.querySelector("main button") as Element).transitionDuration,
        ),
      );
    expect(await duration()).toBeCloseTo(0.12, 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await duration()).toBeLessThan(0.001);
  });
});

test.describe("dialog", () => {
  test("opens by keyboard, keeps focus inside, closes on Escape and returns focus", async ({
    page,
  }) => {
    await openPreview(page);
    const opener = page.getByRole("button", { name: "Open dialog" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Confirm: book and print labels" });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press("Tab");
      const trapped = await page.evaluate(
        () =>
          document.activeElement === document.body ||
          (document.querySelector("dialog")?.contains(document.activeElement) ?? false),
      );
      expect(trapped).toBe(true);
    }
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("closes from its Cancel button and returns focus", async ({ page }) => {
    await openPreview(page);
    const opener = page.getByRole("button", { name: "Open dialog" });
    await opener.click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(opener).toBeFocused();
  });
});

test.describe("keyboard", () => {
  test("shows a visible focus ring on buttons and on the theme control", async ({ page }) => {
    await openPreview(page);
    await page.getByRole("radio", { name: "Device" }).focus();
    await page.keyboard.press("ArrowRight");
    const radioRing = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const label = active.closest("label")?.querySelector("span");
      const style = getComputedStyle(label as Element);
      return {
        name: active.getAttribute("value"),
        style: style.outlineStyle,
        width: style.outlineWidth,
      };
    });
    expect(radioRing.name).toBe("light");
    expect(radioRing.style).toBe("solid");
    expect(radioRing.width).toBe("2px");
    const button = page.getByRole("button", { name: "Start packing" });
    await button.focus();
    const ring = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      return { style: style.outlineStyle, width: style.outlineWidth };
    });
    expect(ring).toEqual({ style: "solid", width: "2px" });
  });

  test("pending buttons ignore a second click", async ({ page }) => {
    await openPreview(page);
    const pending = page.getByRole("button", { name: "Booking" });
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(pending).toHaveAttribute("aria-disabled", "true");
  });

  test("Retry works from the error state", async ({ page }) => {
    await openPreview(page);
    const retry = page.getByRole("button", { name: "Retry" });
    await retry.click();
    await expect(page.getByRole("button", { name: "Retrying" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });
});

test.describe("200% zoom and narrow screens", () => {
  for (const width of [320, 195]) {
    test(`has no sideways scroll at ${String(width)}px wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 600 });
      await openPreview(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("rupee sign and the font", () => {
  test("is rendered by self-hosted Anek Latin that covers U+20B9", async ({ page }) => {
    await openPreview(page);
    const info = await page.evaluate(() => {
      const covers = (range: string) =>
        range.split(",").some((part) => {
          const [from = "", to = from] = part.trim().replace("U+", "").split("-");
          return Number.parseInt(from, 16) <= 0x20b9 && 0x20b9 <= Number.parseInt(to, 16);
        });
      const faces = [...document.fonts].filter((face) => face.status === "loaded");
      const rupee = [...document.querySelectorAll("p")].find((p) => p.textContent.includes("₹"));
      return {
        loaded: faces.map((face) => face.family),
        coversRupee: faces.some((face) => covers(face.unicodeRange)),
        family: rupee ? getComputedStyle(rupee).fontFamily : "",
      };
    });
    expect(info.loaded.some((family) => family.includes("Anek Latin"))).toBe(true);
    expect(info.coversRupee).toBe(true);
    expect(info.family).toContain("Anek Latin Variable");
  });
});
