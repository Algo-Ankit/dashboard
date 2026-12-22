import type { z } from "zod";
import type { stockAdjustment } from "./api/inventory.js";
import { stockFigures } from "./stock.js";

interface StockRow {
  track_inventory: boolean;
  on_hand: number;
  reserved: number;
  units_7d: number | null;
}

type Tone = "neutral" | "warning" | "danger";

const STILL_COUNTING = "Still counting";
const MAX_ON_HAND = 1_000_000;
const SOON_DAYS = 5;
const tones = { red: "danger", amber: "warning", neutral: "neutral" } as const;
const numbers = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export function count(value: number): string {
  return numbers.format(value);
}

function figures({ on_hand, reserved, units_7d }: StockRow) {
  return stockFigures({ onHand: on_hand, reserved, units7d: units_7d });
}

function days(value: number | null): string {
  return value === 1 ? "1 day" : `${count(value ?? 0)} days`;
}

export function daysLeft(row: StockRow): { text: string; tone: Tone } {
  if (!row.track_inventory) return { text: "Not tracked", tone: "neutral" };
  const { state, tone, daysLeft: left } = figures(row);
  const texts = {
    out_of_stock: "Out of stock",
    unknown: STILL_COUNTING,
    no_sales: "No recent sales",
    less_than_one_day: "Less than 1 day",
    in_stock: days(left),
  };
  return { text: texts[state], tone: tones[tone] };
}

export function sellsPerDay(row: StockRow): string {
  const { sellsPerDay: rate } = figures(row);
  return rate === null ? STILL_COUNTING : count(rate);
}

export function inventoryHeading(rows: StockRow[]): string {
  const tracked = rows.filter((row) => row.track_inventory);
  if (rows.length === 0 || tracked.some((row) => row.units_7d === null)) return "Inventory";
  const soon = tracked.filter((row) => (figures(row).daysLeft ?? Infinity) <= SOON_DAYS).length;
  if (soon === 0) return "Nothing runs out within 5 days";
  return soon === 1
    ? "1 variant runs out within 5 days"
    : `${count(soon)} variants run out within 5 days`;
}

export function variantName(item: { product_title: string; variant_title: string }): string {
  return `${item.product_title} · ${item.variant_title}`;
}

export type StockMode = "change" | "set";

type StockChange =
  | { problem: string }
  | { body: z.input<typeof stockAdjustment>; onHand: number; available: number };

const digits = String.raw`(?:\d{1,9}|\d{1,3}(?:,\d{2,3})*,\d{3})`;
const written = { change: new RegExp(`^[+-]?${digits}$`), set: new RegExp(`^${digits}$`) };

function limitProblem(onHand: number, reserved: number): string | null {
  if (onHand > MAX_ON_HAND) return `On hand can be up to ${count(MAX_ON_HAND)}`;
  if (onHand >= reserved) return null;
  return reserved === 0
    ? "On hand cannot go below 0"
    : `On hand cannot go below ${count(reserved)}, the number reserved for shoppers`;
}

export function stockChange(
  row: Omit<StockRow, "units_7d"> & { version: number },
  mode: StockMode,
  typed: string,
): StockChange {
  const text = typed.trim().replace("\u2212", "-");
  if (!written[mode].test(text)) return { problem: "Enter a whole number" };
  const amount = Number(text.replaceAll(",", ""));
  const onHand = mode === "change" ? row.on_hand + amount : amount;
  const problem = limitProblem(onHand, row.reserved);
  if (problem) return { problem };
  const next = { onHand, available: onHand - row.reserved };
  const expected_version = row.version;
  if (mode === "change") {
    if (amount === 0) return { problem: "Enter how many to add or remove" };
    return { body: { expected_version, delta: amount }, ...next };
  }
  const body = { expected_version, on_hand: onHand, seen_on_hand: row.on_hand };
  if (!row.track_inventory) return { body: { ...body, track_inventory: true }, ...next };
  if (onHand === row.on_hand) return { problem: `On hand is already ${count(onHand)}` };
  return { body, ...next };
}
