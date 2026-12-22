import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import {
  orderDetailAnswer,
  orderSearchAnswer,
  ordersSummaryAnswer,
  type orderSearchBody,
} from "../../shared/api/orders.js";
import { useSessionEnded } from "./client.js";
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

export function useOrderDetail(identity: string, orderId: string) {
  const ended = useSessionEnded();
  return useQuery({
    queryKey: storeKey(identity, "orders", "detail", orderId),
    queryFn: () => request(`/orders/${encodeURIComponent(orderId)}`, { schema: orderDetailAnswer }),
    enabled: !ended,
    refetchInterval: EVERY_MINUTE,
  });
}
