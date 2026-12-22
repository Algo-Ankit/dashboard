export const ORDERS_LIST = "orders-list";

export function focusList(orderId?: string): void {
  const link = orderId
    ? document.querySelector<HTMLElement>(`[data-order="${CSS.escape(orderId)}"]`)
    : null;
  (link ?? document.getElementById(ORDERS_LIST))?.focus();
}
