import { describe, expect, it } from "vitest";
import {
  fulfillmentLabel,
  itemsText,
  ordersHeading,
  orderNumber,
  formatPhone,
  searchProblem,
  waitingText,
  restockText,
  refundReason,
} from "./order-text.js";

const paid = Date.parse("2026-01-01T12:00:00.000Z");
const order = {
  payment_status: "paid",
  fulfillment_status: "unfulfilled",
  created_at: new Date(paid).toISOString(),
};
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe("waitingText", () => {
  it("counts down the hold and ends it at exactly 30 minutes", () => {
    expect(waitingText(order, paid)).toEqual({ held: true, text: "Ready to pack in 30 min" });
    expect(waitingText(order, paid + 30 * MINUTE - 1000)).toEqual({
      held: true,
      text: "Ready to pack in 1 min",
    });
    expect(waitingText(order, paid + 30 * MINUTE)).toEqual({
      held: false,
      late: false,
      text: "30m",
    });
  });

  it("is late only after more than 24 hours", () => {
    expect(waitingText(order, paid + DAY)).toMatchObject({ late: false, text: "24h 00m" });
    expect(waitingText(order, paid + DAY + 1000)).toMatchObject({ late: true });
  });

  it("says nothing once the order is not waiting to be packed", () => {
    expect(waitingText({ ...order, fulfillment_status: "shipped" }, paid)).toBeNull();
    expect(waitingText({ ...order, payment_status: "refunded" }, paid)).toBeNull();
  });
});

describe("order words", () => {
  it("writes the heading for any count", () => {
    expect(ordersHeading(7, 2)).toBe("7 to pack, 2 are late");
    expect(ordersHeading(3, 1)).toBe("3 to pack, 1 is late");
    expect(ordersHeading(1, 0)).toBe("1 to pack");
    expect(ordersHeading(0, 0)).toBe("Nothing to pack");
  });

  it("writes numbers, phones, statuses and items", () => {
    expect(orderNumber(1007)).toBe("#1007");
    expect(formatPhone("+919823041128")).toBe("+91 98230 41128");
    expect(formatPhone("12345")).toBe("12345");
    expect(fulfillmentLabel("unfulfilled")).toBe("To pack");
    const item = { title: "Linen Shirt", variant_title: "M", quantity: 2 };
    expect(itemsText(item, 1)).toBe("Linen Shirt M · 2");
    expect(itemsText(item, 3)).toBe("Linen Shirt M + 2");
    expect(itemsText(null, null)).toBeNull();
  });
});

describe("searchProblem", () => {
  it("accepts order numbers and phones however they are typed", () => {
    for (const text of ["1007", "#1007", "98230 41128", "+91 98230-41128", "09823041128", ""]) {
      expect(searchProblem(text)).toBeNull();
    }
  });

  it("explains how to search otherwise", () => {
    for (const text of ["Meera", "10a7", "1234567890123", "0", "#", "+91", "-"]) {
      expect(searchProblem(text)).toBe("Search by order number or full phone number.");
    }
  });
});

describe("restockText", () => {
  const line = { title: "Basket", variant_title: "", quantity: 3, restocked_quantity: 0 };

  it("says what went back in stock", () => {
    expect(restockText({ ...line, restocked_quantity: 3 }, true)).toBe(
      "Basket: 3 put back in stock",
    );
  });

  it("says what could not be put back, in part or in full", () => {
    expect(restockText(line, true)).toBe(
      "Basket: 3 could not be put back, correct it in Inventory if you count its stock",
    );
    expect(restockText({ ...line, restocked_quantity: 1 }, true)).toBe(
      "Basket: 1 put back in stock, 2 could not be put back, correct it in Inventory if you count its stock",
    );
  });

  it("says when the seller left the stock out", () => {
    expect(restockText(line, false)).toBe("Basket: not put back in stock");
  });
});

describe("refundReason", () => {
  it.each([
    ["duplicate_payment", "Paid twice"],
    ["paid_after_expiry", "Paid too late"],
    ["amount_mismatch", "Wrong amount"],
    ["currency_mismatch", "Wrong currency"],
    ["something_new", "Payment to return"],
  ])("names %s", (reason, label) => {
    expect(refundReason(reason)).toBe(label);
  });
});
