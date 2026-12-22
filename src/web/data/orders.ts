import { useQuery } from "@tanstack/react-query";
import { ordersSummaryAnswer } from "../../shared/api/orders.js";
import { useSessionEnded } from "./client.js";
import { request } from "./request.js";
import { storeKey } from "./session.js";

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
