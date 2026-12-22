import { z } from "zod";
import { FakeError, fromMap } from "./http.ts";
import type { Shop, State } from "./state.ts";

export const ref = z.string().regex(/^[a-f\d]{24}$/i);
export const variantId = z
  .string()
  .max(64)
  .regex(/^[a-z\d]+(?:-[a-z\d]+)*$/);
export const versionNumber = z.int().positive();

export function checkedVersion(current: number, expected: number): void {
  if (current !== expected)
    throw new FakeError(409, "VERSION_CONFLICT", { current_version: current });
}

export function slugOf(name: string, fallback: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{Mark}/gu, "")
      .replace(/[^a-z\d]+/g, "-")
      .replace(/^-|-$/g, "") || fallback
  );
}

export function record(shop: Shop, state: State, reverse: (() => number) | null) {
  const ledger_entry_id = state.uid();
  shop.ledger.set(ledger_entry_id, { reverse, undone: false });
  return { ledger_entry_id };
}

export function undo(shop: Shop, state: State, id: string) {
  const entry = fromMap(shop.ledger, id, "LEDGER_ENTRY_NOT_FOUND");
  if (entry.undone) throw new FakeError(409, "ALREADY_UNDONE");
  if (entry.reverse === null) throw new FakeError(422, "NOT_REVERSIBLE");
  const version = entry.reverse();
  entry.undone = true;
  return { undone: id, version, ...record(shop, state, null) };
}
