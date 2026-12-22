import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stockFigures } from "./stock.js";

describe("stock calculations", () => {
  it.each([
    [
      { onHand: 5, reserved: 2, units7d: 21 },
      { available: 3, sellsPerDay: 3, daysLeft: 1, orderAmount: 18 },
    ],
    [
      { onHand: 8, reserved: 2, units7d: 14 },
      { available: 6, sellsPerDay: 2, daysLeft: 3, orderAmount: 8 },
    ],
    [
      { onHand: 9, reserved: 1, units7d: 14 },
      { available: 8, sellsPerDay: 2, daysLeft: 4, orderAmount: 6 },
    ],
    [
      { onHand: 6, reserved: 1, units7d: 7 },
      { available: 5, sellsPerDay: 1, daysLeft: 5, orderAmount: 2 },
    ],
    [
      { onHand: 9, reserved: 0, units7d: 7 },
      { available: 9, sellsPerDay: 1, daysLeft: 9, orderAmount: 0 },
    ],
  ])("derives stock figures for %o from the design", (input, figures) => {
    expect(stockFigures(input)).toMatchObject(figures);
  });

  it("floors days using the full seven-day sales count", () => {
    expect(stockFigures({ onHand: 2, reserved: 1, units7d: 3 })).toMatchObject({
      available: 1,
      sellsPerDay: 3 / 7,
      daysLeft: 2,
      orderAmount: 2,
    });
  });

  it("returns the smallest order covering seven-day sales and floors days for generated counts", () => {
    return fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (onHand, reserved, units7d) => {
          const figures = stockFigures({ onHand, reserved, units7d });
          const { available, orderAmount, daysLeft } = figures;
          expect(available + reserved).toBe(onHand);
          expect(orderAmount).not.toBeNull();
          expect(daysLeft).not.toBeNull();

          const order = orderAmount ?? Number.NaN;
          const days = daysLeft ?? Number.NaN;
          expect(order).toBeGreaterThanOrEqual(0);
          expect(available + order).toBeGreaterThanOrEqual(units7d);
          if (order > 0) expect(available + order - 1).toBeLessThan(units7d);
          expect(days * units7d).toBeLessThanOrEqual(available * 7);
          expect((days + 1) * units7d).toBeGreaterThan(available * 7);
        },
      ),
    );
  });
});

describe("stock states and tones", () => {
  it.each([
    [0, "out_of_stock", "red"],
    [1, "in_stock", "red"],
    [2, "in_stock", "amber"],
    [5, "in_stock", "amber"],
    [6, "in_stock", "neutral"],
  ])("reports %i days left as %s with tone %s", (daysLeft, state, tone) => {
    expect(stockFigures({ onHand: daysLeft, reserved: 0, units7d: 7 })).toMatchObject({
      daysLeft,
      state,
      tone,
    });
  });

  it("distinguishes less than one day of stock from having none", () => {
    expect(stockFigures({ onHand: 1, reserved: 0, units7d: 8 })).toMatchObject({
      available: 1,
      daysLeft: 0,
      state: "less_than_one_day",
      tone: "red",
    });
  });

  it("treats negative availability as out of stock", () => {
    expect(stockFigures({ onHand: 1, reserved: 2, units7d: 7 })).toMatchObject({
      available: -1,
      daysLeft: -1,
      orderAmount: 8,
      state: "out_of_stock",
      tone: "red",
    });
  });

  it("reports no recent sales without calculating days left", () => {
    expect(stockFigures({ onHand: 2, reserved: 0, units7d: 0 })).toMatchObject({
      sellsPerDay: 0,
      daysLeft: null,
      orderAmount: 0,
      state: "no_sales",
      tone: "neutral",
    });
  });

  it("does not invent demand figures when sales have not been counted", () => {
    expect(stockFigures({ onHand: 2, reserved: 0, units7d: null })).toMatchObject({
      available: 2,
      sellsPerDay: null,
      daysLeft: null,
      orderAmount: null,
      state: "unknown",
      tone: "neutral",
    });
  });

  it.each([0, null])("flags zero available units when units sold is %s", (units7d) => {
    expect(stockFigures({ onHand: 2, reserved: 2, units7d })).toMatchObject({
      available: 0,
      daysLeft: null,
      state: "out_of_stock",
      tone: "red",
    });
  });
});
