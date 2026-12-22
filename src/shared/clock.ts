type Instant = Date | number | string;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const HOLD_MS = 30 * MINUTE_MS;
const MAX_DATE_MS = 8.64e15;
const TIMESTAMP =
  /^(?:(?<year>[+-]\d{6}|\d{4})-(?<month>\d{2})-(?<day>\d{2})[T ]|(?:[A-Z]{3}, )?(?<textDay>\d{1,2}) (?<textMonth>[A-Z]{3}) (?<textYear>-?\d{4,6}) )\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})\s*$/i;
const MONTH_NAMES = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const IST_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  timeZoneName: "longOffset",
});
const IST_DATE_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h12",
});

function isCalendarDate(year: number, month: number, day: number): boolean {
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lastDay = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  return day >= 1 && day <= lastDay;
}

function timestampMs(instant: string): number {
  const date = TIMESTAMP.exec(instant)?.groups;
  if (!date) {
    throw new RangeError(
      "An instant string requires a complete timestamp and an explicit time zone",
    );
  }
  const year = Number(date["year"] ?? date["textYear"]);
  const month =
    date["month"] === undefined
      ? MONTH_NAMES.indexOf((date["textMonth"] ?? "").toLowerCase()) + 1
      : Number(date["month"]);
  const day = Number(date["day"] ?? date["textDay"]);
  if (!isCalendarDate(year, month, day)) throw new RangeError("Invalid calendar date in timestamp");
  return Date.parse(instant);
}

function instantMs(instant: Instant): number {
  const ms = typeof instant === "string" ? timestampMs(instant) : instant.valueOf();
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_DATE_MS) {
    throw new RangeError("Invalid instant");
  }
  return ms;
}

function istOffsetMs(ms: number): number {
  const offset = IST_OFFSET.formatToParts(ms).find((part) => part.type === "timeZoneName")?.value;
  if (!offset) throw new RangeError("Missing Asia/Kolkata offset");
  const [hours = 0, minutes = 0, seconds = 0] = offset.slice(4).split(":").map(Number);
  const sign = offset.startsWith("GMT-") ? -1 : 1;
  return sign * ((hours * 60 + minutes) * MINUTE_MS + seconds * 1_000);
}

function istLocalMs(instant: Instant): number {
  const ms = Math.trunc(instantMs(instant));
  return ms + istOffsetMs(ms);
}

function istBoundary(localMs: number): string {
  let before = Math.max(Math.floor(localMs) - DAY_MS, -MAX_DATE_MS);
  let after = Math.min(Math.ceil(localMs), MAX_DATE_MS);
  if (!(before < after)) throw new RangeError("Invalid IST day boundary");

  const beforeOffset = istOffsetMs(before);
  const afterOffset = istOffsetMs(after);
  if (localMs <= before + beforeOffset || localMs > after + afterOffset) {
    throw new RangeError("Invalid IST day boundary");
  }
  if (beforeOffset === afterOffset) return new Date(localMs - afterOffset).toISOString();

  while (after - before > 1) {
    const middle = before + Math.floor((after - before) / 2);
    if (middle + istOffsetMs(middle) < localMs) before = middle;
    else after = middle;
  }
  return new Date(after).toISOString();
}

export function istParts(instant: Instant) {
  const localMs = istLocalMs(instant);
  const midnightMs = Math.floor(localMs / DAY_MS) * DAY_MS;
  const midnight = new Date(midnightMs);
  return {
    day: midnight.toISOString().slice(0, -"T00:00:00.000Z".length),
    hour: Math.floor((localMs - midnightMs) / (60 * MINUTE_MS)),
    weekday: midnight.getUTCDay(),
  };
}

export function istDayRange(
  instant: Instant,
  { days = 1, endDayOffset = 0 }: { days?: number; endDayOffset?: number } = {},
) {
  if (!Number.isSafeInteger(days) || days <= 0) {
    throw new RangeError("days must be a positive safe integer");
  }
  if (!Number.isSafeInteger(endDayOffset)) {
    throw new RangeError("endDayOffset must be a safe integer");
  }
  const localDay = Math.floor(istLocalMs(instant) / DAY_MS);
  const end = (localDay + endDayOffset + 1) * DAY_MS;
  return {
    from: istBoundary(end - days * DAY_MS),
    to: istBoundary(end),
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
