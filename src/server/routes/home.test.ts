import { afterEach, expect, it } from "vitest";
import {
  dashboardHarness,
  HOUR,
  NOW,
  type Harness,
} from "../../../dev/fake-backend/dashboard-harness.js";
import { homeAnswer } from "../../shared/api/home.js";

let harness: Harness | undefined;
afterEach(async () => {
  await harness?.close();
});

it("returns complete Home figures and empty groups for a new store", async () => {
  harness = await dashboardHarness();
  harness.reset();
  harness.owner.shop.products.clear();
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body).toMatchObject({
    server_time: new Date(NOW).toISOString(),
    to_pack: { count: 0, value_paise: 0, late_count: 0 },
    today: {
      sales_paise: 0,
      orders: 0,
      average_order_paise: null,
      same_time_yesterday_paise: 0,
      hourly: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        today_paise: hour <= 5 ? 0 : null,
        yesterday_paise: 0,
      })),
    },
    last_7_days: { sales_paise: 0, previous_paise: 0 },
    on_the_way: { parcels: 0 },
    running_out: [],
    pack_first: [],
    best_sellers: [],
    delivery_charge_missing: true,
  });
});

it("counts paid and shipped sales across IST periods, excluding cancelled orders", async () => {
  harness = await dashboardHarness();
  harness.reset();
  const active = harness.addOrder(HOUR);
  const beforeMidnight = harness.addOrder(5.5 * HOUR + 1, (order) => {
    order.fulfillment_status = "shipped";
  });
  harness.addOrder(24 * HOUR + HOUR, (order) => {
    order.status = "cancelled";
    order.fulfillment_status = "cancelled";
  });
  const sameTimeYesterday = harness.addOrder(25 * HOUR);
  const previousWeek = harness.addOrder(24 * 9 * HOUR);
  const response = await harness.owner.get("/home");
  expect(response.status).toBe(200);
  const body = homeAnswer.parse(response.body);
  expect(body).toMatchObject({
    today: {
      sales_paise: active.pricing.total_paise,
      orders: 1,
      average_order_paise: active.pricing.total_paise,
      same_time_yesterday_paise: sameTimeYesterday.pricing.total_paise,
    },
    last_7_days: {
      sales_paise:
        active.pricing.total_paise +
        beforeMidnight.pricing.total_paise +
        sameTimeYesterday.pricing.total_paise,
      previous_paise: previousWeek.pricing.total_paise,
    },
    on_the_way: { parcels: 1 },
  });
  expect(body.today.hourly[4]).toEqual({
    hour: 4,
    today_paise: active.pricing.total_paise,
    yesterday_paise: sameTimeYesterday.pricing.total_paise,
  });
  expect(body.today.hourly[6]).toEqual({ hour: 6, today_paise: null, yesterday_paise: 0 });
  expect(body.today.hourly[23]).toEqual({
    hour: 23,
    today_paise: null,
    yesterday_paise: beforeMidnight.pricing.total_paise,
  });
});
