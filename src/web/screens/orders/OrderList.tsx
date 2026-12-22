import { useSyncExternalStore } from "react";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "../../components/index.js";
import { rowKey, useOrderSearch, type OrderTab, type SearchItem } from "../../data/orders.js";
import { useServerNow } from "../../useServerNow.js";
import { OrderCard, OrderTable } from "./OrderRows.js";
import { PaymentCard } from "./PaymentRows.js";
import { RefundOrderCard } from "./RefundOrderCard.js";

const emptyTabs: Record<OrderTab, string> = {
  to_pack: "Nothing to pack",
  shipped: "Nothing is on the way",
  delivered: "Nothing delivered yet",
  refunds: "No refunds waiting",
  cancelled: "No cancelled orders",
  all: "No orders yet",
};

const WIDE = "(min-width: 1280px)";

function watchWidth(listener: () => void): () => void {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", listener);
  return () => {
    media.removeEventListener("change", listener);
  };
}

interface RowsProps {
  items: SearchItem[];
  tab: OrderTab;
  serverTime: string;
  receivedAt: number;
}

function Rows({ items, tab, serverTime, receivedAt }: RowsProps) {
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE).matches);
  const now = useServerNow(serverTime, receivedAt);
  const orders = items.flatMap((item) => ("order_id" in item ? [item] : []));
  if (wide && tab !== "refunds") return <OrderTable rows={orders} tab={tab} now={now} />;
  return (
    <ul className="divide-y divide-outline-subtle">
      {items.map((item) => (
        <Row key={rowKey(item)} item={item} tab={tab} now={now} />
      ))}
    </ul>
  );
}

function Row({ item, tab, now }: { item: SearchItem; tab: OrderTab; now: number }) {
  if (!("order_id" in item)) return <PaymentCard payment={item} />;
  if (tab === "refunds") return <RefundOrderCard order={item} now={now} />;
  return <OrderCard order={item} tab={tab} now={now} />;
}

function Results({ identity, tab, query }: { identity: string; tab: OrderTab; query: string }) {
  const search = useOrderSearch(identity, tab, query);
  const first = search.data?.pages[0];

  if (search.isError && !search.isFetchNextPageError) {
    return (
      <ErrorState
        title="We could not load your orders"
        description="Check your connection and try again."
        retrying={search.isFetching}
        onRetry={() => void search.refetch()}
      />
    );
  }
  if (!search.data || !first) return <LoadingState label="Loading orders" />;
  const all = search.data.pages.flatMap((page) => page.items);
  const items = [...new Map(all.map((item) => [rowKey(item), item])).values()];
  if (items.length === 0) {
    return query ? (
      <EmptyState
        title="No orders match that search"
        description="Check the number and try again."
      />
    ) : (
      <EmptyState title={emptyTabs[tab]} description="New paid orders show up here." />
    );
  }
  return (
    <>
      <Rows
        items={items}
        tab={tab}
        serverTime={first.server_time}
        receivedAt={search.dataUpdatedAt}
      />
      {search.hasNextPage ? (
        <div className="flex flex-col items-center gap-gutter-sm p-gutter-lg">
          {search.isFetchNextPageError ? (
            <p role="alert" className="text-label-md text-danger">
              Could not load more. Try again.
            </p>
          ) : null}
          <Button pending={search.isFetchingNextPage} onClick={() => void search.fetchNextPage()}>
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function OrderList(props: { identity: string; tab: OrderTab; query: string }) {
  return (
    <Card as="section" aria-label="Orders list" className="overflow-hidden">
      <Results {...props} />
    </Card>
  );
}
