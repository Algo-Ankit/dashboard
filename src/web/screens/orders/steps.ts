import type { OrderWrite } from "../../data/orders.js";

export interface Pending {
  write: OrderWrite;
  title: string;
  lines: string[];
  note: string;
}

export type Step =
  | { kind: "choose" }
  | { kind: "form"; version: number }
  | { kind: "cancel"; version: number }
  | { kind: "refund"; version: number }
  | { kind: "confirm"; pending: Pending };

export function stepVersion(step: Step): number | null {
  if (step.kind === "choose") return null;
  return step.kind === "confirm" ? step.pending.write.body.expected_version : step.version;
}
