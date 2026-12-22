import { readOrderAgain, sendOrderWrite, type OrderWrite } from "../../data/orders.js";
import { useWrite } from "../../writeStore.js";

export function useOrderWrite(identity: string, orderId: string) {
  const { send, ...rest } = useWrite({
    key: `${identity}:${orderId}`,
    what: "order",
    reread: async () => (await readOrderAgain(identity, orderId)).version,
  });
  return {
    ...rest,
    send: (write: OrderWrite) =>
      send(write.body.expected_version, () => sendOrderWrite(identity, orderId, write)),
  };
}
