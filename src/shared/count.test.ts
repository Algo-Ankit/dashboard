import { describe, expect, it } from "vitest";
import { countBadge } from "./count.js";

describe("countBadge", () => {
  it("is hidden at zero and unknown", () => {
    expect(countBadge(0)).toBeNull();
    expect(countBadge(undefined)).toBeNull();
  });

  it("shows the number up to 99 and 99+ above", () => {
    expect(countBadge(1)).toBe("1");
    expect(countBadge(99)).toBe("99");
    expect(countBadge(100)).toBe("99+");
  });
});
