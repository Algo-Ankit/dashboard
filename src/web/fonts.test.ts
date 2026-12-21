import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const RUPEE = 0x20b9;
const GLYF_INDEX = 10;
const LOCA_INDEX = 11;
const HMTX_INDEX = 3;
const CMAP_INDEX = 0;
const ARBITRARY_TAG = 63;

function readBase128(bytes: Buffer, start: number): { value: number; next: number } {
  let value = 0;
  let cursor = start;
  for (let i = 0; i < 5; i += 1) {
    const byte = bytes.readUInt8(cursor);
    cursor += 1;
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return { value, next: cursor };
    }
  }
  throw new Error("Bad UIntBase128");
}

function isTransformed(index: number, version: number): boolean {
  if (index === GLYF_INDEX || index === LOCA_INDEX) {
    return version === 0;
  }
  if (index === HMTX_INDEX) {
    return version === 1;
  }
  return version !== 0;
}

function extractCmap(woff2: Buffer): Buffer {
  const numTables = woff2.readUInt16BE(12);
  const compressedSize = woff2.readUInt32BE(20);
  let cursor = 48;
  let offset = 0;
  let cmapStart = -1;
  let cmapLength = 0;
  for (let i = 0; i < numTables; i += 1) {
    const flags = woff2.readUInt8(cursor);
    cursor += 1;
    const index = flags & 0x3f;
    if (index === ARBITRARY_TAG) {
      cursor += 4;
    }
    const original = readBase128(woff2, cursor);
    cursor = original.next;
    let stored = original.value;
    if (isTransformed(index, flags >> 6)) {
      const transform = readBase128(woff2, cursor);
      cursor = transform.next;
      stored = transform.value;
    }
    if (index === CMAP_INDEX) {
      cmapStart = offset;
      cmapLength = stored;
    }
    offset += stored;
  }
  const tables = brotliDecompressSync(woff2.subarray(cursor, cursor + compressedSize));
  if (cmapStart < 0) {
    throw new Error("No cmap table");
  }
  return tables.subarray(cmapStart, cmapStart + cmapLength);
}

function format4Glyph(cmap: Buffer, base: number, codePoint: number): number {
  const segCount = cmap.readUInt16BE(base + 6) / 2;
  const endCodes = base + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const deltas = startCodes + segCount * 2;
  const rangeOffsets = deltas + segCount * 2;
  for (let i = 0; i < segCount; i += 1) {
    if (codePoint > cmap.readUInt16BE(endCodes + i * 2)) continue;
    const start = cmap.readUInt16BE(startCodes + i * 2);
    if (codePoint < start) return 0;
    const delta = cmap.readInt16BE(deltas + i * 2);
    const rangeOffset = cmap.readUInt16BE(rangeOffsets + i * 2);
    if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
    const glyph = cmap.readUInt16BE(rangeOffsets + i * 2 + rangeOffset + (codePoint - start) * 2);
    return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
  }
  return 0;
}

function format12Glyph(cmap: Buffer, base: number, codePoint: number): number {
  const groups = cmap.readUInt32BE(base + 12);
  for (let i = 0; i < groups; i += 1) {
    const at = base + 16 + i * 12;
    const start = cmap.readUInt32BE(at);
    const end = cmap.readUInt32BE(at + 4);
    if (codePoint >= start && codePoint <= end) {
      return cmap.readUInt32BE(at + 8) + codePoint - start;
    }
  }
  return 0;
}

function glyphFor(cmap: Buffer, codePoint: number): number {
  const subtables = cmap.readUInt16BE(2);
  for (let i = 0; i < subtables; i += 1) {
    const base = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(base);
    const glyph =
      format === 4
        ? format4Glyph(cmap, base, codePoint)
        : format === 12
          ? format12Glyph(cmap, base, codePoint)
          : 0;
    if (glyph !== 0) return glyph;
  }
  return 0;
}

function fontFile(name: string): Buffer {
  const require = createRequire(import.meta.url);
  return readFileSync(require.resolve(`@fontsource-variable/anek-latin/files/${name}`));
}

describe("self-hosted Anek Latin", () => {
  it("is woff2", () => {
    expect(fontFile("anek-latin-latin-ext-wght-normal.woff2").subarray(0, 4).toString()).toBe(
      "wOF2",
    );
  });

  it("has a glyph for the rupee sign U+20B9", () => {
    const cmap = extractCmap(fontFile("anek-latin-latin-ext-wght-normal.woff2"));
    expect(glyphFor(cmap, RUPEE)).toBeGreaterThan(0);
  });

  it("has glyphs for digits and the comma used in Indian grouping", () => {
    const cmap = extractCmap(fontFile("anek-latin-latin-wght-normal.woff2"));
    for (const char of "0123456789,.") {
      expect(glyphFor(cmap, char.codePointAt(0) ?? 0)).toBeGreaterThan(0);
    }
  });

  it("the parser can tell a missing glyph from a present one", () => {
    const cmap = extractCmap(fontFile("anek-latin-latin-wght-normal.woff2"));
    expect(glyphFor(cmap, 0x1f600)).toBe(0);
  });
});
