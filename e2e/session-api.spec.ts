import { expect, test } from "@playwright/test";
import { ordersSummaryAnswer } from "../src/shared/api/orders.js";
import { sessionAnswer } from "../src/shared/api/session.js";

test("browser signs in, reads a tenant order summary and signs out through the dashboard server", async ({
  page,
}) => {
  expect((await page.goto("/dashboard/orders"))?.status()).toBe(200);
  const answers = await page.evaluate(async () => {
    const path = "/api/dashboard";
    const before = await fetch(`${path}/session`);
    const headers = { "Content-Type": "application/json" };
    const login = await fetch(`${path}/session`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email: "first@fake.test", password: "fake-owner" }),
    });
    const summary = await fetch(`${path}/orders/summary`);
    const session: unknown = await login.json();
    const orders: unknown = await summary.json();
    const logout = await fetch(`${path}/session`, { method: "DELETE", headers });
    const after = await fetch(`${path}/session`);
    return {
      statuses: [before.status, login.status, summary.status, logout.status, after.status],
      session,
      orders,
      cache: summary.headers.get("Cache-Control"),
    };
  });
  expect(answers.statuses).toEqual([401, 200, 200, 204, 401]);
  expect(answers.cache).toBe("no-store");
  expect(sessionAnswer.parse(answers.session).store).toEqual({
    name: "First shop",
    status: "active",
  });
  expect(ordersSummaryAnswer.parse(answers.orders).refunds).toBe(2);
});
