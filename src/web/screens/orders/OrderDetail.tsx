import { useNavigate } from "@tanstack/react-router";
import { orderNumber, waitingText } from "../../../shared/order-text.js";
import { Button, Card, ErrorState, LoadingState, Tag } from "../../components/index.js";
import { useOrderDetail, type OrderDetail as Order } from "../../data/orders.js";
import { failureCode } from "../../data/request.js";
import { useServerNow } from "../../useServerNow.js";
import { focusList } from "./listFocus.js";
import { OrderActions } from "./OrderActions.js";
import { Customer, History, Items, Money, Shipment } from "./DetailSections.js";

function WaitingTag({ order, receivedAt }: { order: Order; receivedAt: number }) {
  const waiting = waitingText(order, useServerNow(order.server_time, receivedAt));
  if (!waiting) return null;
  if (waiting.held) return <Tag tone="warning">{waiting.text}</Tag>;
  return waiting.late ? (
    <Tag tone="danger">Late, waiting {waiting.text}</Tag>
  ) : (
    <Tag>Waiting {waiting.text}</Tag>
  );
}

function CloseButton({ orderId }: { orderId: string }) {
  const navigate = useNavigate({ from: "/orders" });
  return (
    <Button
      variant="quiet"
      onClick={() => {
        focusList(orderId);
        void navigate({ search: (now) => ({ tab: now.tab }), resetScroll: false });
      }}
    >
      Close
    </Button>
  );
}

function reveal(element: HTMLElement | null): void {
  element?.scrollIntoView({ block: "nearest" });
}

export function OrderDetail({ identity, orderId }: { identity: string; orderId: string }) {
  const { data, error, isFetching, refetch, dataUpdatedAt } = useOrderDetail(identity, orderId);
  const label = data ? `Order ${orderNumber(data.order_number)}` : "Order";

  return (
    <div ref={reveal} className="flex w-full max-w-3xl scroll-mb-28 flex-col gap-gutter-lg">
      <Card as="section" aria-label={label} className="flex flex-col gap-gutter-lg p-gutter-xl">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          {data ? (
            <div className="flex flex-wrap items-center gap-gutter-md">
              <h2 className="text-headline-lg tabular-nums">{orderNumber(data.order_number)}</h2>
              <WaitingTag order={data} receivedAt={dataUpdatedAt} />
            </div>
          ) : null}
          <CloseButton orderId={orderId} />
        </div>
        {data ? (
          <>
            <Items order={data} />
            <Money order={data} />
            <Customer order={data} />
            <Shipment order={data} />
            <History order={data} />
          </>
        ) : null}
        {!data && error ? (
          <ErrorState
            title={
              failureCode(error) === "ORDER_NOT_FOUND"
                ? "This order was not found"
                : "We could not load this order"
            }
            description="Try again, or close and pick another order."
            retrying={isFetching}
            onRetry={() => void refetch()}
          />
        ) : null}
        {!data && !error ? <LoadingState label="Loading the order" /> : null}
      </Card>
      {data ? <OrderActions identity={identity} order={data} receivedAt={dataUpdatedAt} /> : null}
    </div>
  );
}
