import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  THEME_STORAGE_KEY,
  applyTheme,
  parsePreference,
  readPreference,
  resolveTheme,
  writePreference,
  type ThemePreference,
  type ThemeStorage,
} from "./theme.js";

function memoryStorage(initial: Record<string, string> = {}): ThemeStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const blockedAccessor = (): ThemeStorage => {
  throw new DOMException("denied", "SecurityError");
};

const throwingStorage: ThemeStorage = {
  getItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("quota", "QuotaExceededError");
  },
};

describe("resolveTheme", () => {
  it("follows the device when the preference is device", () => {
    expect(resolveTheme("device", true)).toBe("dark");
    expect(resolveTheme("device", false)).toBe("light");
  });

  it("ignores the device when the seller chose", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("parsePreference", () => {
  it("accepts the three known values", () => {
    expect(parsePreference("device")).toBe("device");
    expect(parsePreference("light")).toBe("light");
    expect(parsePreference("dark")).toBe("dark");
  });

  it("falls back to device for anything else", () => {
    for (const raw of [null, undefined, "", "Dark", "blue", 3, {}]) {
      expect(parsePreference(raw)).toBe("device");
    }
  });
});

describe("readPreference and writePreference", () => {
  it("remembers a choice", () => {
    const storage = memoryStorage();
    expect(writePreference(() => storage, "dark")).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(readPreference(() => storage)).toBe("dark");
  });

  it("reads device when nothing is stored or the value is garbage", () => {
    expect(readPreference(() => memoryStorage())).toBe("device");
    expect(readPreference(() => memoryStorage({ [THEME_STORAGE_KEY]: "purple" }))).toBe("device");
  });

  it("survives storage that is missing, blocked or throwing", () => {
    expect(readPreference(() => null)).toBe("device");
    expect(readPreference(blockedAccessor)).toBe("device");
    expect(readPreference(() => throwingStorage)).toBe("device");
    expect(writePreference(() => null, "light")).toBe(false);
    expect(writePreference(blockedAccessor, "light")).toBe(false);
    expect(writePreference(() => throwingStorage, "light")).toBe(false);
  });
});

describe("applyTheme", () => {
  it("sets the resolved theme and the preference on the root element", () => {
    const attributes = new Map<string, string>();
    const root = { setAttribute: (name: string, value: string) => attributes.set(name, value) };
    applyTheme(root, "device", true);
    expect(attributes.get("data-theme")).toBe("dark");
    expect(attributes.get("data-theme-preference")).toBe("device");
    applyTheme(root, "light", true);
    expect(attributes.get("data-theme")).toBe("light");
    expect(attributes.get("data-theme-preference")).toBe("light");
  });
});

describe("theme-boot.js", () => {
  const source = readFileSync(
    path.resolve(import.meta.dirname, "../../../public/theme-boot.js"),
    "utf8",
  );

  const THROW = Symbol("throw");

  function runBoot(stored: string | null | typeof THROW, prefersDark: boolean | typeof THROW) {
    const attributes = new Map<string, string>();
    const window = {
      localStorage: {
        getItem: (): string | null => {
          if (stored === THROW) throw new DOMException("denied", "SecurityError");
          return stored;
        },
      },
      matchMedia: () => {
        if (prefersDark === THROW) throw new Error("no matchMedia");
        return { matches: prefersDark };
      },
    };
    const document = {
      documentElement: { setAttribute: (n: string, v: string) => attributes.set(n, v) },
    };
    vm.runInNewContext(source, { window, document });
    return attributes;
  }

  const stored: (string | null | typeof THROW)[] = [
    null,
    "device",
    "light",
    "dark",
    "nonsense",
    THROW,
  ];

  it("agrees with the typed logic for every stored value and device setting", () => {
    for (const value of stored) {
      for (const dark of [true, false]) {
        const attributes = runBoot(value, dark);
        const preference: ThemePreference = value === THROW ? "device" : parsePreference(value);
        expect(attributes.get("data-theme-preference")).toBe(preference);
        expect(attributes.get("data-theme")).toBe(resolveTheme(preference, dark));
      }
    }
  });

  it("still sets a theme when matchMedia is unavailable", () => {
    expect(runBoot(null, THROW).get("data-theme")).toBe("light");
    expect(runBoot("dark", THROW).get("data-theme")).toBe("dark");
  });
});
