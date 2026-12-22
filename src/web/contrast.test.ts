import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contrastRatio, luminance, mix, parseColor, saturate, type Rgb } from "./contrast.js";

type Theme = "light" | "dark";

const root = path.resolve(import.meta.dirname, "../..");
const css = readFileSync(path.join(root, "src/web/styles/theme.css"), "utf8");
const SATURATE = 1.4;
const MINIMUM = 4.5;
const TEXT_TOKENS = ["on-surface", "muted", "danger", "success", "warning"] as const;

function tokens(theme: Theme): Map<string, string> {
  const selector = theme === "light" ? ":root {" : ':root[data-theme="dark"] {';
  const start = css.indexOf(selector);
  const block = css.slice(start, css.indexOf("}", start));
  const map = new Map<string, string>();
  for (const match of block.matchAll(/--([a-z-]+):\s*([^;]+);/g)) {
    if (match[1] && match[2]) map.set(match[1], match[2].replace(/\s+/g, " ").trim());
  }
  return map;
}

function token(theme: Theme, name: string): string {
  const value = tokens(theme).get(name);
  if (!value) throw new Error(`Missing token --${name} for ${theme}`);
  return value;
}

async function backdropExtremes(theme: Theme): Promise<{ darkest: Rgb; lightest: Rgb }> {
  const file = path.join(root, `src/web/assets/fabric/fabric-${theme}-1376.webp`);
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const background = parseColor(token(theme, "background")).rgb;
  const opacity = Number(token(theme, "fabric-opacity"));
  const wash = Number(token(theme, "fabric-wash"));
  let darkest: Rgb = [255, 255, 255];
  let lightest: Rgb = [0, 0, 0];
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < data.length; i += info.channels) {
    const pixel: Rgb = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    const page = mix(background, wash, mix(pixel, opacity, background));
    const seen = saturate(page, SATURATE);
    const l = luminance(seen);
    if (l < low) [low, darkest] = [l, seen];
    if (l > high) [high, lightest] = [l, seen];
  }
  return { darkest, lightest };
}

function cardOver(theme: Theme, backdrop: Rgb): Rgb {
  const fill = parseColor(token(theme, "glass-fill"));
  return mix(fill.rgb, fill.alpha, backdrop);
}

describe.each<Theme>(["light", "dark"])("%s theme text on a glass card", (theme) => {
  it.each(TEXT_TOKENS)(
    "%s keeps 4.5:1 over the darkest and lightest fabric pixel",
    async (name) => {
      const { darkest, lightest } = await backdropExtremes(theme);
      const text = parseColor(token(theme, name)).rgb;
      for (const backdrop of [darkest, lightest]) {
        expect(contrastRatio(text, cardOver(theme, backdrop))).toBeGreaterThanOrEqual(MINIMUM);
      }
    },
  );

  it("keeps 4.5:1 on the solid fallback surfaces", () => {
    for (const surface of ["surface", "surface-subtle"]) {
      const background = parseColor(token(theme, surface)).rgb;
      for (const name of TEXT_TOKENS) {
        const text = parseColor(token(theme, name)).rgb;
        expect(contrastRatio(text, background), `${name} on ${surface}`).toBeGreaterThanOrEqual(
          MINIMUM,
        );
      }
    }
  });

  it("keeps 4.5:1 for tag text on its own background", () => {
    for (const tone of ["success", "warning", "danger"]) {
      const text = parseColor(token(theme, tone)).rgb;
      const background = parseColor(token(theme, `${tone}-bg`)).rgb;
      expect(contrastRatio(text, background), tone).toBeGreaterThanOrEqual(MINIMUM);
    }
  });
});

describe("button text", () => {
  it("keeps 4.5:1 for the main button and the selected control", () => {
    const accent = parseColor("#ffd23f").rgb;
    const hover = parseColor("#f2c229").rgb;
    const onAccent = parseColor("#10201f").rgb;
    expect(contrastRatio(onAccent, accent)).toBeGreaterThanOrEqual(MINIMUM);
    expect(contrastRatio(onAccent, hover)).toBeGreaterThanOrEqual(MINIMUM);
    for (const theme of ["light", "dark"] as const) {
      const primary = parseColor(token(theme, "primary")).rgb;
      const onPrimary = parseColor(token(theme, "on-primary")).rgb;
      expect(contrastRatio(onPrimary, primary)).toBeGreaterThanOrEqual(MINIMUM);
    }
  });
});
