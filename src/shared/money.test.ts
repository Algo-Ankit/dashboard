import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatPaise, parseRupees } from "./money.js";

describe("formatPaise", () => {
  it.each([
    [0, "₹0"],
    [99_900, "₹999"],
    [100_000, "₹1,000"],
    [10_000_000, "₹1,00,000"],
    [1_000_000_000, "₹1,00,00,000"],
    [1, "₹0.01"],
    [179_550, "₹1,795.50"],
    [-100_000, "-₹1,000"],
    [-1, "-₹0.01"],
  ])("formats %i paise as %s", (paise, label) => {
    expect(formatPaise(paise)).toBe(label);
  });
});

describe("parseRupees", () => {
  it.each([
    ["1,795", 179_500],
    ["1795.5", 179_550],
    [" 0.01 ", 1],
    ["0", 0],
    ["9,99,999.99", 99_999_999],
    ["10,00,000", 100_000_000],
  ])("parses %s into %i paise", (rupees, paise) => {
    expect(parseRupees(rupees)).toEqual({ ok: true, paise });
  });

  it.each([
    ["1795.555", "precision"],
    ["-1", "negative"],
    ["", "required"],
    ["   ", "required"],
    ["abc", "invalid"],
    ["1e3", "invalid"],
    ["1,,795", "invalid"],
    ["17,95", "invalid"],
    ["10,00,000.01", "too_large"],
    ["1000001", "too_large"],
    ["9999999999999999999", "too_large"],
  ])("rejects %s with a %s reason", (rupees, reason) => {
    expect(parseRupees(rupees)).toEqual({ ok: false, reason });
  });

  it("rejects overlong rupee input before normalization", () => {
    expect(parseRupees(`${"0".repeat(63)}1`)).toEqual({ ok: true, paise: 100 });
    expect.soft(parseRupees(`${"0".repeat(64)}1`)).toEqual({ ok: false, reason: "too_long" });
    expect.soft(parseRupees(`${" ".repeat(64)}1`)).toEqual({ ok: false, reason: "too_long" });
  });

  it("recovers every generated in-range integer from its formatted rupee amount", () => {
    return fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000_000 }), (paise) => {
        expect(parseRupees(formatPaise(paise).slice(1))).toEqual({ ok: true, paise });
      }),
    );
  });
});
