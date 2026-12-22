import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stockAdjustment } from "./api/inventory.js";
import {
  daysLeft,
  inventoryHeading,
  sellsPerDay,
  stockChange,
  type StockMode,
} from "./inventory-text.js";

const row = { track_inventory: true, on_hand: 12, reserved: 2, units_7d: 7, version: 3 };

describe("days left", () => {
  it.each([
    [{}, "10 days", "neutral"],
    [{ on_hand: 7 }, "5 days", "warning"],
    [{ on_hand: 3 }, "1 day", "danger"],
    [{ on_hand: 3, units_7d: 8 }, "Less than 1 day", "danger"],
    [{ on_hand: 2 }, "Out of stock", "danger"],
    [{ on_hand: 2, units_7d: null }, "Out of stock", "danger"],
    [{ units_7d: 0 }, "No recent sales", "neutral"],
    [{ units_7d: null }, "Still counting", "neutral"],
    [{ track_inventory: false }, "Not tracked", "neutral"],
  ])("%o shows %s", (change, text, tone) => {
    expect(daysLeft({ ...row, ...change })).toEqual({ text, tone });
  });
});

it.each([
  [21, "3"],
  [1, "0.1"],
  [10, "1.4"],
  [0, "0"],
  [null, "Still counting"],
])("%s units in a week sells %s a day", (units_7d, text) => {
  expect(sellsPerDay({ ...row, units_7d })).toBe(text);
});

describe("heading", () => {
  const soon = { ...row, on_hand: 7 };
  it.each([
    [[row], "Nothing runs out within 5 days"],
    [[row, soon], "1 variant runs out within 5 days"],
    [[soon, { ...row, on_hand: 2 }], "2 variants run out within 5 days"],
    [[{ ...soon, track_inventory: false }], "Nothing runs out within 5 days"],
    [[{ ...soon, units_7d: 0 }], "Nothing runs out within 5 days"],
    [[soon, { ...soon, units_7d: null }], "Inventory"],
    [[], "Inventory"],
  ])("%o", (rows, text) => {
    expect(inventoryHeading(rows)).toBe(text);
  });
});

describe("stock change", () => {
  it("adds, removes and sets with the number the seller saw", () => {
    expect(stockChange(row, "change", "+5")).toEqual({
      body: { expected_version: 3, delta: 5 },
      onHand: 17,
      available: 15,
    });
    expect(stockChange(row, "change", "\u22124")).toMatchObject({ body: { delta: -4 }, onHand: 8 });
    expect(stockChange(row, "set", " 1,200 ")).toEqual({
      body: { expected_version: 3, on_hand: 1200, seen_on_hand: 12 },
      onHand: 1200,
      available: 1198,
    });
  });

  it("starts tracking with a count, also when the count is the same", () => {
    const untracked = { ...row, track_inventory: false, on_hand: 0, reserved: 0 };
    expect(stockChange(untracked, "set", "0")).toMatchObject({
      body: { on_hand: 0, seen_on_hand: 0, track_inventory: true },
      available: 0,
    });
  });

  it.each([
    ["change", "", "Enter a whole number"],
    ["change", "1.5", "Enter a whole number"],
    ["change", "1,5", "Enter a whole number"],
    ["change", "1 5", "Enter a whole number"],
    ["change", "two", "Enter a whole number"],
    ["change", "0", "Enter how many to add or remove"],
    ["change", "-11", "On hand cannot go below 2, the number reserved for shoppers"],
    ["change", "999999", "On hand can be up to 10,00,000"],
    ["set", "-1", "Enter a whole number"],
    ["set", "1", "On hand cannot go below 2, the number reserved for shoppers"],
    ["set", "12", "On hand is already 12"],
    ["set", "1000001", "On hand can be up to 10,00,000"],
  ] as const)("%s %s is refused", (mode, typed, problem) => {
    expect(stockChange(row, mode, typed)).toEqual({ problem });
  });

  it("only ever builds a request the server accepts", () => {
    const count = fc.integer({ min: 0, max: 1_000_000 });
    const mode = fc.constantFrom<StockMode>("change", "set");
    return fc.assert(
      fc.property(count, count, fc.integer(), mode, (a, b, n, chosen) => {
        const at = { ...row, on_hand: Math.max(a, b), reserved: Math.min(a, b) };
        const change = stockChange(at, chosen, String(n));
        if ("problem" in change) return;
        expect(stockAdjustment.safeParse(change.body).success).toBe(true);
        expect(change.available).toBe(change.onHand - at.reserved);
        expect(change.available).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});
