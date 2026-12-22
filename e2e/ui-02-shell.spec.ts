import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { schemes, viewports } from "./helpers.js";
import { allScreensOn, expect, signIn, test } from "./support/app.js";

const sections = ["Home", "Orders", "Products", "Inventory", "Shipping", "Insights"];

async function open(page: Page, address = "/dashboard"): Promise<void> {
  await page.goto(address);
  await signIn(page);
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
}

const nav = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });
const ordersLink = (page: Page) => nav(page).getByRole("link", { name: /^Orders/ });
const summary = (toPack: number) => ({
  json: {
    to_pack: toPack,
    late: 0,
    waiting_paise: 0,
    refunds: 0,
    server_time: "2026-01-02T12:00:00.000Z",
  },
});

test("a screen that is off has no navigation item and its address is not found", async ({
  page,
}) => {
  await page.goto("/dashboard/orders");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Orders/ })).toHaveCount(0);
});

test.describe("on a PC", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.beforeEach(async ({ page }) => {
    await allScreensOn(page);
  });

  test("every screen has an address and Back works", async ({ page }) => {
    await open(page);
    for (const section of sections) {
      await nav(page)
        .getByRole("link", { name: new RegExp(`^${section}`) })
        .click();
      await expect(page.getByRole("heading", { name: section, level: 1 })).toBeVisible();
      await expect(
        nav(page).getByRole("link", { name: new RegExp(`^${section}`) }),
      ).toHaveAttribute("aria-current", "page");
    }
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Shipping", level: 1 })).toBeVisible();
  });

  test("the account menu shows the store, the account and its links", async ({ page }) => {
    await open(page);
    const opener = page.getByRole("button", { name: /First shop/ });
    await opener.click();
    await expect(page.getByText("first@fake.test")).toBeVisible();
    await expect(page.getByRole("link", { name: "View my store" })).toHaveAttribute(
      "href",
      "https://first-shop.persai.test",
    );
    await expect(page.getByRole("link", { name: "Shipping settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(opener).toHaveAttribute("aria-expanded", "false");
    await expect(opener).toBeFocused();
    await opener.click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("heading", { name: "Log in to your dashboard" })).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/?$/);
  });

  test("the theme button switches and is remembered", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: /Light \/ Dark/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  for (const [count, label] of [
    [7, "7"],
    [99, "99"],
    [100, "99+"],
  ] as const) {
    test(`Orders shows ${label} for ${String(count)} to pack`, async ({ page }) => {
      await page.route("**/api/dashboard/orders/summary", (route) => route.fulfill(summary(count)));
      await open(page);
      await expect(ordersLink(page)).toHaveAccessibleName(`Orders ${label} to pack`);
    });
  }

  test("the count is hidden at 0 and refreshes each minute only while visible", async ({
    page,
  }) => {
    await page.clock.install();
    let calls = 0;
    await page.route("**/api/dashboard/orders/summary", (route) => {
      calls += 1;
      return route.fulfill(summary(calls === 1 ? 0 : 3));
    });
    await open(page);
    await expect.poll(() => calls).toBe(1);
    await expect(ordersLink(page)).toHaveAccessibleName("Orders");
    await page.clock.runFor(61_000);
    await expect(ordersLink(page)).toHaveAccessibleName("Orders 3 to pack");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      window.dispatchEvent(new Event("visibilitychange"));
    });
    const seen = calls;
    await page.clock.runFor(180_000);
    expect(calls).toBe(seen);
  });

  test("a suspended store says what still works", async ({ page }) => {
    await page.goto("/dashboard");
    await signIn(page, "suspended@fake.test");
    await expect(
      page.getByText(
        "Your store is suspended. Changes are blocked, but paid orders can still be sent.",
      ),
    ).toBeVisible();
  });

  test("an expired session shows Session ended once and returns to the same page", async ({
    page,
    app,
  }) => {
    await open(page, "/dashboard/products");
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.id = "unsaved";
      document.querySelector("main")?.append(input);
      input.value = "half typed";
    });
    app.advance(13 * 60 * 60 * 1000);
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    const ended = page.getByRole("dialog", { name: "Your session ended. Log in again" });
    await expect(ended).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Products", level: 1 })).toBeHidden();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(ended).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await ended.getByRole("button", { name: "Log in" }).click();
    await signIn(page);
    await expect(ended).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard\/products$/);
    await expect(page.locator("#unsaved")).toHaveValue("half typed");
  });

  test("signing in as another store after expiry starts clean", async ({ page, app }) => {
    await open(page, "/dashboard/products");
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.id = "unsaved";
      document.querySelector("main section, main div")?.append(input);
    });
    app.advance(13 * 60 * 60 * 1000);
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    const ended = page.getByRole("dialog");
    await ended.getByRole("button", { name: "Log in" }).click();
    await signIn(page, "second@fake.test");
    await expect(page.getByRole("button", { name: /Second shop/ })).toBeVisible();
    await expect(page.locator("#unsaved")).toHaveCount(0);
  });

  test("another store signed in from a second tab replaces everything", async ({
    page,
    context,
  }) => {
    await page.route("**/api/dashboard/orders/summary", async (route) => {
      const session = await route.fetch({
        url: route.request().url().replace("orders/summary", "session"),
      });
      const body = (await session.json()) as { store: { name: string } };
      await route.fulfill(summary(body.store.name === "First shop" ? 4 : 9));
    });
    await open(page);
    await expect(ordersLink(page)).toHaveAccessibleName("Orders 4 to pack");
    const second = await context.newPage();
    await allScreensOn(second);
    await second.goto("/dashboard");
    let revalidate = () => {};
    const sessionPending = new Promise<void>((resolve) => {
      revalidate = resolve;
    });
    await page.route("**/api/dashboard/session", async (route) => {
      await sessionPending;
      await route.continue();
    });
    await second.getByRole("button", { name: /First shop/ }).click();
    try {
      await second.getByRole("button", { name: "Log out" }).click();
      await signIn(second, "second@fake.test");
      await expect(page.getByText("Opening your dashboard")).toBeVisible();
      await expect(page.getByRole("button", { name: /First shop/ })).toHaveCount(0);
      await expect(ordersLink(page)).toHaveCount(0);
    } finally {
      revalidate();
    }
    await expect(page.getByRole("button", { name: /Second shop/ })).toBeVisible();
    await expect(ordersLink(page)).toHaveAccessibleName("Orders 9 to pack");
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await allScreensOn(page);
  });

  test("says when logging out did not work", async ({ page }) => {
    await open(page);
    await page.route("**/api/dashboard/session", (route) =>
      route.request().method() === "DELETE" ? route.abort() : route.continue(),
    );
    await nav(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("alert")).toHaveText("Could not log you out. Try again.");
  });

  test("has a bottom bar, and More closes on Back and Escape", async ({ page }) => {
    await open(page);
    for (const section of ["Home", "Orders", "Products", "Inventory"]) {
      await expect(nav(page).getByRole("link", { name: new RegExp(`^${section}`) })).toBeVisible();
    }
    const more = nav(page).getByRole("button", { name: "More" });
    const sheet = page.getByRole("region", { name: "More" });
    await more.click();
    await expect(sheet.getByRole("link", { name: "Insights" })).toBeVisible();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
    await more.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(more).toBeFocused();
    await more.click();
    await sheet.getByRole("link", { name: "Shipping", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Shipping", level: 1 })).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
    await expect(sheet).toHaveCount(0);
  });
});

for (const viewport of viewports) {
  for (const scheme of schemes) {
    test.describe(`shell at ${viewport.name}px, ${scheme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
      });

      test("fits, is accessible and is screenshotted", async ({ page }) => {
        await allScreensOn(page);
        await page.route("**/api/dashboard/orders/summary", (route) => route.fulfill(summary(7)));
        await open(page, "/dashboard/orders");
        await expect(ordersLink(page)).toHaveAccessibleName("Orders 7 to pack");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        await page.screenshot({
          path: `test-results/screenshots/ui-02/shell-${viewport.name}-${scheme}.png`,
        });
      });
    });
  }
}

test.describe("with a long store name", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("does not scroll sideways", async ({ page }) => {
    await allScreensOn(page);
    await page.route("**/api/dashboard/session", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const body = (await response.json()) as { store: { name: string } };
      body.store.name = "Verylongstorename".repeat(8);
      return route.fulfill({ response, json: body });
    });
    await open(page);
    await page.reload();
    await expect(nav(page)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
