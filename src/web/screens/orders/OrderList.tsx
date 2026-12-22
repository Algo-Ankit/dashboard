import { useSyncExternalStore } from "react";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "../../components/index.js";
import { rowKey, useOrderSearch, type OrderTab, type SearchItem } from "../../data/orders.js";
import { useServerNow } from "../../useServerNow.js";
import { ORDERS_LIST } from "./listFocus.js";
import { OrderCard, OrderTable } from "./OrderRows.js";
import { PaymentCard } from "./PaymentRows.js";
import { RefundOrderCard } from "./RefundOrderCard.js";

const NEW_ORDERS = "New paid orders show up here.";

const emptyTabs: Record<OrderTab, { title: string; description: string }> = {
  to_pack: { title: "Nothing to pack", description: NEW_ORDERS },
  shipped: { title: "Nothing is on the way", description: "Orders you send show up here." },
  delivered: {
    title: "Nothing delivered yet",
    description: "Orders that reach the customer show up here.",
  },
  refunds: {
    title: "No refunds waiting",
    description: "Money you need to return shows up here.",
  },
  cancelled: { title: "No cancelled orders", description: "Orders you cancel show up here." },
  all: { title: "No orders yet", description: NEW_ORDERS },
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

interface RefreshProps {
  shown: boolean;
  retrying: boolean;
  onRetry: () => void;
}

function RefreshFailed({ shown, retrying, onRetry }: RefreshProps) {
  if (!shown) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-subtle p-gutter-lg">
      <p role="alert" className="text-label-md text-danger">
        Could not refresh. This list may be out of date.
      </p>
      <Button pending={retrying} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function Empty({ tab, query }: { tab: OrderTab; query: string }) {
  if (!query) return <EmptyState {...emptyTabs[tab]} />;
  return (
    <EmptyState title="No orders match that search" description="Check the number and try again." />
  );
}

function Results({ identity, tab, query }: { identity: string; tab: OrderTab; query: string }) {
  const search = useOrderSearch(identity, tab, query);
  const newest = search.data?.pages.at(-1);
  const failed = search.isError && !search.isFetchNextPageError;

  if (failed && !search.data) {
    return (
      <ErrorState
        title="We could not load your orders"
        description="Check your connection and try again."
        retrying={search.isFetching}
        onRetry={() => void search.refetch()}
      />
    );
  }
  if (!search.data || !newest) return <LoadingState label="Loading orders" />;
  const all = search.data.pages.flatMap((page) => page.items);
  const items = [...new Map(all.map((item) => [rowKey(item), item])).values()];
  const stale = (
    <RefreshFailed
      shown={failed}
      retrying={search.isFetching}
      onRetry={() => void search.refetch()}
    />
  );
  if (items.length === 0) {
    return (
      <>
        {stale}
        <Empty tab={tab} query={query} />
      </>
    );
  }
  return (
    <>
      {stale}
      <Rows
        items={items}
        tab={tab}
        serverTime={newest.server_time}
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
    <Card
      as="section"
      id={ORDERS_LIST}
      tabIndex={-1}
      aria-label="Orders list"
      className="overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      <Results {...props} />
    </Card>
  );
}
