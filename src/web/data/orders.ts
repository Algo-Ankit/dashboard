import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { queryClient, useSessionEnded } from "./client.js";
import {
  orderDetailAnswer,
  orderSearchAnswer,
  ordersSummaryAnswer,
  type cancelBody,
  type deliverBody,
  type orderSearchBody,
  type refundedBody,
  type resolveBody,
  type shipBody,
  type trackingBody,
} from "../../shared/api/orders.js";
import { request } from "./request.js";
import { storeKey } from "./session.js";

export type OrderTab = z.output<typeof orderSearchBody>["tab"];
export type SearchItem = z.output<typeof orderSearchAnswer>["items"][number];
export type OrderRow = Extract<SearchItem, { order_id: string }>;
export type PaymentRow = Extract<SearchItem, { kind: "payment" }>;
export type OrderDetail = z.output<typeof orderDetailAnswer>;

const EVERY_MINUTE = 60_000;

export function useOrdersSummary(identity: string, wanted: boolean) {
  const ended = useSessionEnded();
  return useQuery({
    queryKey: storeKey(identity, "orders", "summary"),
    queryFn: () => request("/orders/summary", { schema: ordersSummaryAnswer }),
    enabled: wanted && !ended,
    refetchInterval: EVERY_MINUTE,
  });
}

export function rowKey(item: SearchItem): string {
  return "order_id" in item ? item.order_id : `${item.checkout_id}:${item.razorpay_payment_id}`;
}

export function useOrderSearch(identity: string, tab: OrderTab, query: string) {
  const ended = useSessionEnded();
  return useInfiniteQuery({
    queryKey: storeKey(identity, "orders", "search", tab, query),
    queryFn: ({ pageParam }) =>
      request("/orders/search", {
        method: "POST",
        body: { tab, ...(query && { query }), ...(pageParam && { cursor: pageParam }) },
        schema: orderSearchAnswer,
      }),
    initialPageParam: "",
    getNextPageParam: (last) => last.next_cursor,
    enabled: !ended,
    refetchInterval: EVERY_MINUTE,
  });
}

function detailQuery(identity: string, orderId: string) {
  return {
    queryKey: storeKey(identity, "orders", "detail", orderId),
    queryFn: () => request(`/orders/${encodeURIComponent(orderId)}`, { schema: orderDetailAnswer }),
  };
}

export function useOrderDetail(identity: string, orderId: string) {
  const ended = useSessionEnded();
  return useQuery({
    ...detailQuery(identity, orderId),
    enabled: !ended,
    refetchInterval: EVERY_MINUTE,
  });
}

export type OrderWrite =
  | { action: "ship"; body: z.input<typeof shipBody> }
  | { action: "deliver"; body: z.input<typeof deliverBody> }
  | { action: "tracking"; body: z.input<typeof trackingBody> }
  | { action: "cancel"; body: z.input<typeof cancelBody> }
  | { action: "refunded"; body: z.input<typeof refundedBody> };

function refreshLists(identity: string): void {
  for (const part of ["search", "summary"]) {
    void queryClient.invalidateQueries({ queryKey: storeKey(identity, "orders", part) });
  }
}

export async function sendOrderWrite(identity: string, orderId: string, write: OrderWrite) {
  const { queryKey } = detailQuery(identity, orderId);
  const order = await request(`/orders/${encodeURIComponent(orderId)}/${write.action}`, {
    method: write.action === "tracking" ? "PATCH" : "POST",
    body: write.body,
    schema: orderDetailAnswer,
  });
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, order);
  refreshLists(identity);
  return order;
}

export async function readOrderAgain(identity: string, orderId: string): Promise<OrderDetail> {
  const query = detailQuery(identity, orderId);
  await queryClient.cancelQueries({ queryKey: query.queryKey });
  const order = await queryClient.query({ ...query, staleTime: 0 });
  refreshLists(identity);
  return order;
}

export async function resolvePayment(
  identity: string,
  checkoutId: string,
  body: z.input<typeof resolveBody>,
): Promise<void> {
  await request(`/refunds/${encodeURIComponent(checkoutId)}/resolve`, {
    method: "POST",
    body,
    schema: z.undefined(),
  });
  refreshLists(identity);
}

export async function readRefundsAgain(identity: string): Promise<void> {
  await queryClient.refetchQueries(
    { queryKey: storeKey(identity, "orders", "search", "refunds") },
    { throwOnError: true },
  );
  void queryClient.invalidateQueries({ queryKey: storeKey(identity, "orders", "summary") });
}
