import { describe, expect, it, vi } from "vitest";
import { loadDetails } from "./details.js";

describe("detail loading", () => {
  it("runs at most eight reads at once and three hundred new ones in a request", async () => {
    const keys = Array.from({ length: 320 }, (_, index) => String(index));
    let running = 0;
    let most = 0;
    const known = new Map([["0", "kept"]]);
    const read = vi.fn(async (key: string) => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      known.set(key, "read");
    });
    const found = await loadDetails(keys, (key) => known.get(key), read);
    expect(most).toBe(8);
    expect(read).toHaveBeenCalledTimes(300);
    expect(found.get("0")).toBe("kept");
    expect(found.get("300")).toBe("read");
    expect(found.get("301")).toBeUndefined();
  });

  it("stops starting reads after one fails", async () => {
    const read = vi.fn(() => Promise.reject(new Error("down")));
    const keys = Array.from({ length: 50 }, (_, index) => String(index));
    await expect(loadDetails(keys, () => undefined, read)).rejects.toThrow("down");
    expect(read).toHaveBeenCalledTimes(8);
  });
});
