import type { OrderWrite } from "../../data/orders.js";

export interface Pending {
  write: OrderWrite;
  title: string;
  lines: string[];
  note: string;
}

export interface Entered {
  courier: string;
  number: string;
  link: string;
}

export interface CancelEntered {
  reason: string;
  note: string;
  restock: boolean;
}

export interface RefundEntered {
  refund: string;
  note: string;
}

export type FormStep =
  | { kind: "form"; version: number; entered?: Entered }
  | { kind: "cancel"; version: number; entered?: CancelEntered }
  | { kind: "refund"; version: number; entered?: RefundEntered };

export type Step =
  { kind: "choose" } | FormStep | { kind: "confirm"; pending: Pending; back?: FormStep };

export function stepVersion(step: Step): number | null {
  if (step.kind === "choose") return null;
  return step.kind === "confirm" ? step.pending.write.body.expected_version : step.version;
}
