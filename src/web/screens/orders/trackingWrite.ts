import { shipBody, trackingBody } from "../../../shared/api/orders.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Pending } from "./steps.js";

export interface Entered {
  courier: string;
  number: string;
  link: string;
}

export type Built = { pending: Pending } | { problem: string };

const problems: Partial<Record<string, string>> = {
  courier_partner: "Enter the courier, up to 100 characters.",
  awb_number: "Enter the tracking number without tabs or line breaks, up to 64 characters.",
  tracking_url: "The tracking link must be a full link starting with https://",
};

function problemFor(field: PropertyKey | undefined): Built {
  return { problem: problems[String(field)] ?? "Check the details and try again." };
}

function review(write: Pending["write"], entered: Entered, title: string): Built {
  return {
    pending: {
      write,
      title,
      lines: [
        `Courier: ${entered.courier.trim()}`,
        `Tracking number: ${entered.number.trim()}`,
        `Tracking link: ${entered.link.trim() || "none"}`,
      ],
      note: "The shopper will see these details.",
    },
  };
}

function shipWrite(version: number, entered: Entered): Built {
  const link = entered.link.trim();
  const body = shipBody.safeParse({
    expected_version: version,
    courier_partner: entered.courier,
    awb_number: entered.number,
    ...(link && { tracking_url: link }),
  });
  if (!body.success) return problemFor(body.error.issues[0]?.path[0]);
  return review({ action: "ship", body: body.data }, entered, "Booked elsewhere");
}

function changesFrom(now: OrderDetail["tracking"], entered: Entered): Record<string, unknown> {
  const next = {
    courier_partner: entered.courier.trim(),
    awb_number: entered.number.trim(),
    tracking_url: entered.link.trim() || null,
  };
  const keys = ["courier_partner", "awb_number", "tracking_url"] as const;
  return Object.fromEntries(
    keys.filter((key) => next[key] !== now?.[key]).map((key) => [key, next[key]]),
  );
}

function editWrite(order: OrderDetail, version: number, entered: Entered): Built {
  const changes = changesFrom(order.tracking, entered);
  if (Object.keys(changes).length === 0) return { problem: "Nothing changed." };
  const body = trackingBody.safeParse({ expected_version: version, ...changes });
  if (!body.success) return problemFor(body.error.issues[0]?.path[0]);
  return review({ action: "tracking", body: body.data }, entered, "Edit tracking");
}

export function trackingWrite(order: OrderDetail, version: number, entered: Entered): Built {
  return order.fulfillment_status === "shipped"
    ? editWrite(order, version, entered)
    : shipWrite(version, entered);
}
