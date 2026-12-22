import { useState } from "react";
import type { OrderTab } from "../../data/orders.js";
import { useStoreIdentity } from "../../data/session.js";
import { OrderDetail } from "./OrderDetail.js";
import { OrderList } from "./OrderList.js";
import { OrdersHeader } from "./OrdersHeader.js";

interface Props {
  tab?: OrderTab | undefined;
  order?: string | undefined;
}

export function OrdersScreen({ tab = "to_pack", order }: Props) {
  const [query, setQuery] = useState("");
  const identity = useStoreIdentity();
  return (
    <>
      <OrdersHeader identity={identity} tab={tab} onSearch={setQuery} />
      <OrderList identity={identity} tab={tab} query={query} />
      {order ? <OrderDetail key={order} identity={identity} orderId={order} /> : null}
    </>
  );
}
