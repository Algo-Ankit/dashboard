import { AxeBuilder } from "@axe-core/playwright";
import { allScreensOn, expect, signIn, test } from "./support/app.js";

const form = (heading: string) => ({ name: heading });

test("signs in at the address the seller asked for and survives refresh", async ({ page }) => {
  await allScreensOn(page);
  await page.goto("/dashboard/inventory");
  await expect(page.getByRole("heading", form("Log in to your dashboard"))).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "username");
  await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Inventory", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/inventory$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inventory", level: 1 })).toBeVisible();
});

test("does not store the password and ignores an outside return address", async ({ page }) => {
  await allScreensOn(page);
  await page.goto("/dashboard/sign-in?next=https://example.com");
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard\/?$/);
  const stored = await page.evaluate(() =>
    JSON.stringify([
      window.localStorage,
      window.sessionStorage,
      document.cookie,
      window.history.state,
    ]),
  );
  expect(stored).not.toContain("fake-owner");
});

const failures = [
  ["first@fake.test", "wrong", "The email or password is wrong."],
  ["none@fake.test", "fake-owner", "This account has no store yet. Ask PersAI to set it up."],
  [
    "multiple@fake.test",
    "fake-owner",
    "This account has more than one store. The dashboard works with one. Ask PersAI for help.",
  ],
] as const;

for (const [email, password, message] of failures) {
  test(`shows one message for ${email} with ${password}`, async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert")).toHaveText(message);
  });
}

test("says when there were too many tries", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByLabel("Email").fill("first@fake.test");
  await page.getByLabel("Password").fill("wrong");
  const button = page.getByRole("button", { name: "Log in" });
  for (let attempt = 0; attempt < 11; attempt += 1) {
    await button.click();
    await expect(button).not.toHaveAttribute("aria-busy", "true");
  }
  await expect(page.getByRole("alert")).toHaveText(
    "Too many tries. Wait a few minutes, then try again.",
  );
});

test("says when the sign-in service is down", async ({ page, app }) => {
  await page.goto("/dashboard");
  await expect(page.getByLabel("Email")).toBeVisible();
  app.fake.setMode("down");
  await signIn(page);
  await expect(page.getByRole("alert")).toHaveText(
    "We cannot log you in right now. Try again in a minute.",
  );
});

test("says when the device is offline", async ({ page, context }) => {
  await page.goto("/dashboard");
  await expect(page.getByLabel("Email")).toBeVisible();
  await context.setOffline(true);
  await signIn(page);
  await expect(page.getByRole("alert")).toHaveText(
    "You are offline. Check your internet connection and try again.",
  );
});

test("shows an error with Retry when the backend answers nonsense", async ({ page, app }) => {
  await page.goto("/dashboard");
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1, name: /to pack/ })).toBeVisible();
  app.advance(61_000);
  app.fake.setMode("nonsense");
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("We could not open your dashboard");
  app.fake.setMode("normal");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the sign-in page passes accessibility checks", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByLabel("Email")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
