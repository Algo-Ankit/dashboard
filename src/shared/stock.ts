type StockInput = { onHand: number; reserved: number; units7d: number | null };
type StockStatus = {
  state: "out_of_stock" | "less_than_one_day" | "in_stock" | "no_sales" | "unknown";
  tone: "red" | "amber" | "neutral";
};

const DAYS_PER_WEEK = 7;

function stockStatus(
  available: number,
  units7d: number | null,
  daysLeft: number | null,
): StockStatus {
  if (available <= 0) return { state: "out_of_stock", tone: "red" };
  if (units7d === null) return { state: "unknown", tone: "neutral" };
  if (daysLeft === null) return { state: "no_sales", tone: "neutral" };
  if (daysLeft === 0) return { state: "less_than_one_day", tone: "red" };
  if (daysLeft === 1) return { state: "in_stock", tone: "red" };
  if (daysLeft <= 5) return { state: "in_stock", tone: "amber" };
  return { state: "in_stock", tone: "neutral" };
}

export function stockFigures({ onHand, reserved, units7d }: StockInput) {
  const available = onHand - reserved;
  const daysLeft = units7d ? Math.floor((available * DAYS_PER_WEEK) / units7d) : null;
  return {
    available,
    sellsPerDay: units7d === null ? null : units7d / DAYS_PER_WEEK,
    daysLeft,
    orderAmount: units7d === null ? null : Math.max(0, units7d - available),
    ...stockStatus(available, units7d, daysLeft),
  };
}
