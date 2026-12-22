import { randomBytes } from "node:crypto";
import { sampleProduct, type Category, type LedgerEntry, type Shipping } from "./catalog-data.ts";
import { createRefund, seedOrder } from "./orders-data.ts";

function uid(): string {
  return randomBytes(12).toString("hex");
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
}

function store(name: string, slug: string, status: Store["status"]): Store {
  return { id: uid(), name, slug, status };
}

function account(email: string, stores: Store[]) {
  return { admin: { id: uid(), email, role: "store_owner" }, stores };
}

function sampleShop(now: number) {
  const stamp = new Date(now).toISOString();
  const product = sampleProduct(uid(), stamp);
  const ready = seedOrder(product, uid, now - 90_000_000, 1001);
  const held = seedOrder(product, uid, now - 600_000, 1002);
  const paid = seedOrder(product, uid, now - 3_600_000, 1003);
  paid.status = "cancelled";
  paid.fulfillment_status = "cancelled";
  paid.payment_status = "refund_pending";
  paid.cancelled_at = stamp;
  const cancelled = createRefund(paid, "order_cancelled", stamp);
  const stray = createRefund(seedOrder(product, uid, now, 1004), "paid_after_expiry", stamp, null);
  const settings: { shipping: Shipping | null } = { shipping: null };
  return {
    orders: new Map([ready, held, paid].map((order) => [order.order_id, order])),
    refunds: new Map([cancelled, stray].map((refund) => [refund.checkout_id, refund])),
    products: new Map([[product.id, product]]),
    categories: new Map<string, Category>(),
    ledger: new Map<string, LedgerEntry>(),
    ...settings,
  };
}

export function createState(now: () => number) {
  const first = store("First shop", "first-shop", "active");
  const second = store("Second shop", "second-shop", "active");
  const suspended = store("Suspended shop", "suspended-shop", "suspended");
  const accounts = new Map([
    ["first@fake.test", account("first@fake.test", [first])],
    ["second@fake.test", account("second@fake.test", [second])],
    ["suspended@fake.test", account("suspended@fake.test", [suspended])],
    ["none@fake.test", account("none@fake.test", [])],
    ["multiple@fake.test", account("multiple@fake.test", [first, second])],
  ]);
  return {
    now,
    accounts,
    sessions: new Map<string, { user: Account; expires: number }>(),
    shops: new Map([first, second, suspended].map((shop) => [shop.id, sampleShop(now())])),
    newSession: () => randomBytes(32).toString("base64url"),
    uid,
  };
}

type Account = ReturnType<typeof account>;
export type State = ReturnType<typeof createState>;
export type Shop = ReturnType<typeof sampleShop>;
