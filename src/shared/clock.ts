type Instant = Date | number | string;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const HOLD_MS = 30 * MINUTE_MS;
const IST_OFFSET_MS = (5 * 60 + 30) * MINUTE_MS;
const MAX_DATE_MS = 8.64e15;
const EXPLICIT_TIME_ZONE = /(?:[\d\s]Z|\b(?:UTC|GMT)|:\d{2}(?:\.\d+)?\s*[+-]\d{2}:?\d{2})\s*$/i;
const IST_DATE_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h12",
});

function instantMs(instant: Instant): number {
  if (typeof instant === "string" && !EXPLICIT_TIME_ZONE.test(instant)) {
    throw new RangeError("An instant string requires an explicit time zone");
  }
  const ms = typeof instant === "string" ? Date.parse(instant) : instant.valueOf();
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_DATE_MS) {
    throw new RangeError("Invalid instant");
  }
  return ms;
}

export function istParts(instant: Instant) {
  const local = new Date(instantMs(instant) + IST_OFFSET_MS);
  return {
    day: local.toISOString().slice(0, 10),
    hour: local.getUTCHours(),
    weekday: local.getUTCDay(),
  };
}

export function istDayRange(
  instant: Instant,
  { days = 1, endDayOffset = 0 }: { days?: number; endDayOffset?: number } = {},
) {
  const localDay = Math.floor((instantMs(instant) + IST_OFFSET_MS) / DAY_MS);
  const end = (localDay + endDayOffset + 1) * DAY_MS - IST_OFFSET_MS;
  return {
    from: new Date(end - days * DAY_MS).toISOString(),
    to: new Date(end).toISOString(),
  };
}

export function formatIstDateTime(instant: Instant): string {
  return IST_DATE_TIME.format(instantMs(instant));
}

export function formatWaitingTime(paidAt: Instant, now: Instant): string {
  const minutes = Math.max(0, Math.floor((instantMs(now) - instantMs(paidAt)) / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${String(minutes)}m`;
  return `${String(hours)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function orderClock(paidAt: Instant, now: Instant) {
  const payment = instantMs(paidAt);
  const current = instantMs(now);
  const bookable = payment + HOLD_MS;
  return {
    bookableAt: new Date(bookable).toISOString(),
    onHold: current < bookable,
    holdMinutes: Math.max(0, Math.ceil((bookable - current) / MINUTE_MS)),
    late: current - payment > DAY_MS,
  };
}
