import { ApiError } from "../backend/client.js";

const WINDOW_MS = 900_000;
const MAX_ATTEMPTS = 10;
const MAX_VISITORS = 50_000;

export function createSignInLimiter(now: () => number) {
  const visitors = new Map<string, { end: number; count: number }>();
  return (address: string): void => {
    const current = now();
    for (const [old, window] of visitors) {
      if (window.end > current) break;
      visitors.delete(old);
    }
    const window = visitors.get(address);
    if (window !== undefined && window.count < MAX_ATTEMPTS) {
      window.count += 1;
      return;
    }
    if (window === undefined && visitors.size < MAX_VISITORS) {
      visitors.set(address, { end: current + WINDOW_MS, count: 1 });
      return;
    }
    const seconds = Math.ceil(((window?.end ?? current + WINDOW_MS) - current) / 1000);
    throw new ApiError(
      429,
      {
        code: "RATE_LIMITED",
        message: "Too many requests",
        details: { retry_after_seconds: seconds },
      },
      String(seconds),
    );
  };
}
