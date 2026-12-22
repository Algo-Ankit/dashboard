import { afterEach, expect, it } from "vitest";
import { dashboardHarness, type Harness } from "../../../dev/fake-backend/dashboard-harness.js";
import { errorEnvelope } from "../../shared/api/errors.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});

it("reads an unset delivery charge and saves exact paise, including a null threshold", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  const path = "/shipping/charge";
  expect(await owner.get(path)).toMatchObject({ status: 200, body: { shipping: null } });
  for (const shipping of [
    { flat_rate_paise: 1_000_000, free_above_paise: 100_000_000 },
    { flat_rate_paise: 0, free_above_paise: null },
  ]) {
    expect(await owner.put(path, shipping)).toMatchObject({ status: 200, body: { shipping } });
  }
  expect(await owner.get(path)).toMatchObject({
    status: 200,
    body: { shipping: { flat_rate_paise: 0, free_above_paise: null } },
  });
});

it("refuses a zero free threshold, unknown fields and shipping writes to a suspended store", async () => {
  harness = await dashboardHarness();
  const path = "/shipping/charge";
  const valid = { flat_rate_paise: 50, free_above_paise: null };
  for (const body of [
    { ...valid, free_above_paise: 0 },
    { ...valid, actor: "agent" },
  ]) {
    const response = await harness.owner.put(path, body);
    expect(response.status).toBe(400);
    expect(errorEnvelope.parse(response.body).error.code).toBe("VALIDATION_ERROR");
  }
  const suspended = await harness.signIn("suspended@fake.test");
  expect((await suspended.get(path)).status).toBe(200);
  const refused = await suspended.put(path, valid);
  expect(refused.status).toBe(409);
  expect(errorEnvelope.parse(refused.body).error.code).toBe("STORE_NOT_ACTIVE");
});
