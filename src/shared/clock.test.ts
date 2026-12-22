import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  formatIstDateTime,
  formatWaitingTime,
  istDayRange,
  istParts,
  orderClock,
} from "./clock.js";

describe("IST calendar", () => {
  it("moves from Sunday to Monday at IST midnight, including the hour", () => {
    expect(istParts("2026-12-20T18:29:59.999Z")).toEqual({
      day: "2026-12-20",
      hour: 23,
      weekday: 0,
    });
    expect(istParts("2026-12-20T18:30:00.000Z")).toEqual({
      day: "2026-12-21",
      hour: 0,
      weekday: 1,
    });
    expect(istParts("2026-12-21T00:00:00.001+05:30")).toEqual({
      day: "2026-12-21",
      hour: 0,
      weekday: 1,
    });
  });

  it("gives an inclusive start and exclusive end at IST midnight", () => {
    const midnight = new Date("2026-12-20T18:30:00.000Z");
    expect(istDayRange(midnight.getTime() - 1)).toEqual({
      from: "2026-12-19T18:30:00.000Z",
      to: "2026-12-20T18:30:00.000Z",
    });
    expect(istDayRange(midnight)).toEqual({
      from: "2026-12-20T18:30:00.000Z",
      to: "2026-12-21T18:30:00.000Z",
    });
  });

  it("uses the same Asia/Kolkata day and hour for wartime labels, parts and ranges", () => {
    const instant = "1944-12-20T18:00:00Z";
    expect.soft(formatIstDateTime(instant)).toBe("21 Dec, 12:30 am");
    expect.soft(istParts(instant)).toEqual({ day: "1944-12-21", hour: 0, weekday: 4 });
    expect.soft(istDayRange(instant)).toEqual({
      from: "1944-12-20T17:30:00.000Z",
      to: "1944-12-21T17:30:00.000Z",
    });
  });

  it("starts a calendar day at the offset transition when local midnight is skipped", () => {
    const transition = "1905-12-31T18:38:50Z";
    expect.soft(istParts("1905-12-31T18:38:49.999Z").day).toBe("1905-12-31");
    expect.soft(istParts(transition)).toEqual({ day: "1906-01-01", hour: 0, weekday: 1 });
    expect.soft(istDayRange(transition)).toEqual({
      from: "1905-12-31T18:38:50.000Z",
      to: "1906-01-01T18:30:00.000Z",
    });
  });

  it("calculates calendar ranges across month and year boundaries", () => {
    const instant = "2027-01-02T12:00:00.000Z";
    expect(istDayRange(instant, { days: 7 })).toEqual({
      from: "2026-12-26T18:30:00.000Z",
      to: "2027-01-02T18:30:00.000Z",
    });
    expect(istDayRange(instant, { days: 7, endDayOffset: -7 })).toEqual({
      from: "2026-12-19T18:30:00.000Z",
      to: "2026-12-26T18:30:00.000Z",
    });
  });

  it("rejects invalid day counts and end-day offsets", () => {
    const instant = "2026-12-20T12:00:00Z";
    for (const days of [0.5, 0, -1, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
      expect
        .soft(() => istDayRange(instant, { days }), `days=${String(days)}`)
        .toThrow(
          expect.objectContaining({
            name: "RangeError",
            message: "days must be a positive safe integer",
          }),
        );
    }
    for (const endDayOffset of [0.5, Number.MIN_SAFE_INTEGER - 1, NaN, Infinity]) {
      expect
        .soft(() => istDayRange(instant, { endDayOffset }), `endDayOffset=${String(endDayOffset)}`)
        .toThrow(
          expect.objectContaining({
            name: "RangeError",
            message: "endDayOffset must be a safe integer",
          }),
        );
    }
  });

  it("every generated instant falls within its IST calendar day", () => {
    return fc.assert(
      fc.property(fc.integer({ min: 0, max: Date.UTC(2100, 0, 1) }), (instant) => {
        const { from, to } = istDayRange(instant);
        expect(Date.parse(from)).toBeLessThanOrEqual(instant);
        expect(Date.parse(to)).toBeGreaterThan(instant);
        expect(istParts(from).day).toBe(istParts(instant).day);
        expect(istParts(from).hour).toBe(0);
        expect(istParts(to).hour).toBe(0);
      }),
    );
  });
});

describe("order clock state", () => {
  const paidAt = "2026-12-20T18:15:00Z";

  it("rejects offset-free strings and invalid instants", () => {
    expect.soft(() => istParts("2026-12-20T20:00:00")).toThrow(RangeError);
    expect.soft(() => istParts("-2026")).toThrow(RangeError);
    expect.soft(() => istParts("20 Dec 2026 13:04 Marchz")).toThrow(RangeError);

    for (const now of ["invalid", "2026-13-20T20:00:00Z", new Date(NaN), NaN, 8.64e15 + 1]) {
      expect.soft(() => orderClock(paidAt, now)).toThrow(RangeError);
    }
  });

  it("rejects timestamps with impossible calendar dates", () => {
    for (const instant of [
      "2026-02-30T20:00:00Z",
      "2026-02-29T12:00:00+05:30",
      "1900-02-29T12:00:00Z",
      "2026-04-31T12:00:00Z",
      "Mon, 30 Feb 2026 20:00:00 GMT",
    ]) {
      expect.soft(() => istParts(instant), instant).toThrow(RangeError);
      expect.soft(() => orderClock(instant, paidAt), instant).toThrow(RangeError);
    }
  });

  it("accepts timezone-qualified leap days", () => {
    expect(istParts("2000-02-29T18:00:00Z").day).toBe("2000-02-29");
    expect(istParts("2024-02-29T23:00:00-05:00").day).toBe("2024-03-01");
    expect(istParts("2024-02-29T23:00-0500").day).toBe("2024-03-01");
    expect(istParts(new Date("2024-02-29T18:00:00Z").toUTCString()).day).toBe("2024-02-29");
  });

  it.each([
    ["2026-12-20T18:27:59.000Z", true, 18],
    ["2026-12-20T18:44:59.000Z", true, 1],
    ["2026-12-20T18:45:00.000Z", false, 0],
    ["2026-12-20T18:45:01.000Z", false, 0],
  ])("reports the hold at %s as %s with %i minutes left", (now, onHold, holdMinutes) => {
    expect(orderClock(paidAt, now)).toEqual({
      bookableAt: "2026-12-20T18:45:00.000Z",
      onHold,
      holdMinutes,
      late: false,
    });
  });

  it.each([
    ["2026-12-21T18:14:59.000Z", false],
    ["2026-12-21T18:15:00.000Z", false],
    ["2026-12-21T18:15:00.001Z", true],
    ["2026-12-21T18:15:01.000Z", true],
  ])("reports lateness at %s as %s", (now, late) => {
    expect(orderClock(paidAt, now).late).toBe(late);
  });
});

describe("order clock labels", () => {
  it.each([
    ["2026-12-20T07:25:00Z", "20 Dec, 12:55 pm"],
    ["2026-12-20T08:00:00Z", "20 Dec, 1:30 pm"],
    ["2026-12-20T18:30:00Z", "21 Dec, 12:00 am"],
    ["2026-12-20T06:30:00Z", "20 Dec, 12:00 pm"],
  ])("formats %s as %s in IST", (instant, label) => {
    expect(formatIstDateTime(instant)).toBe(label);
  });

  it.each([
    ["2026-12-21T12:40:00Z", "29h 15m"],
    ["2026-12-20T07:37:59Z", "12m"],
    ["2026-12-20T11:25:00Z", "4h 00m"],
    ["2026-12-20T08:30:00Z", "1h 05m"],
    ["2026-12-20T07:25:59Z", "0m"],
    ["2026-12-20T07:24:59Z", "0m"],
  ])("shows the elapsed wait at %s as %s", (now, label) => {
    expect(formatWaitingTime("2026-12-20T07:25:00Z", now)).toBe(label);
  });
});
