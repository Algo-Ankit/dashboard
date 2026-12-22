const PAISE_PER_RUPEE = 100n;
const MAX_PRICE_PAISE = 100_000_000n;
const RUPEE_AMOUNT = /^(\d+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d+))?$/;

export function formatPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const amount = BigInt(Math.abs(paise));
  const rupees = (amount / PAISE_PER_RUPEE).toLocaleString("en-IN");
  const remainder = amount % PAISE_PER_RUPEE;
  const fraction = remainder === 0n ? "" : `.${String(remainder).padStart(2, "0")}`;
  return `${sign}₹${rupees}${fraction}`;
}

type RupeesResult =
  | { ok: true; paise: number }
  | { ok: false; reason: "required" | "negative" | "invalid" | "precision" | "too_large" };

export function parseRupees(input: string): RupeesResult {
  const amount = input.trim();
  if (amount === "") return { ok: false, reason: "required" };
  if (amount.startsWith("-")) return { ok: false, reason: "negative" };

  const match = RUPEE_AMOUNT.exec(amount);
  const whole = match?.[1];
  if (whole === undefined) return { ok: false, reason: "invalid" };

  const fraction = match?.[2] ?? "";
  if (fraction.length > 2) return { ok: false, reason: "precision" };

  const digits = whole.replaceAll(",", "").replace(/^0+/, "");
  if (digits.length > 7) return { ok: false, reason: "too_large" };

  const paise = BigInt(digits) * PAISE_PER_RUPEE + BigInt(fraction.padEnd(2, "0"));
  if (paise > MAX_PRICE_PAISE) return { ok: false, reason: "too_large" };
  return { ok: true, paise: Number(paise) };
}
