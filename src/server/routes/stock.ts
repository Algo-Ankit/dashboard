import { productDetail, recordId, variantId } from "../../shared/api/catalog.js";
import { adjustedStock, stockAdjustment } from "../../shared/api/inventory.js";
import { ApiError, backendError, type createBackendClient } from "../backend/client.js";
import type { Scope } from "../backend/orders.js";
import type { SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";

type Backend = ReturnType<typeof createBackendClient>;

async function checkOnHand(
  backend: Backend,
  scope: Scope,
  product: { id: string; variant: string },
  seenOnHand: number,
): Promise<void> {
  const path = `/admin/products/${product.id}`;
  const { body } = await backend({ path, schema: productDetail, scope });
  if (body.id !== product.id) throw backendError();
  if (body.status === "archived" || body.is_deleted) {
    throw new ApiError(409, { code: "PRODUCT_ARCHIVED", message: "Request failed", details: null });
  }
  const variant = body.variants.find(({ variant_id }) => variant_id === product.variant);
  if (variant === undefined) {
    throw new ApiError(404, { code: "VARIANT_NOT_FOUND", message: "Not found", details: null });
  }
  const { on_hand, reserved } = variant.inventory;
  if (on_hand !== seenOnHand) {
    throw new ApiError(409, {
      code: "STOCK_CHANGED",
      message: "Stock changed",
      details: { on_hand, reserved },
    });
  }
}

export function stockRoute(backend: Backend, signedIn: SignedIn): Route {
  return {
    method: "patch",
    path: "/inventory/:product_id/:variant_id",
    async handle(req, res) {
      const { scope } = await signedIn(req);
      const id = recordId.parse(req.params["product_id"]);
      const variant = variantId.parse(req.params["variant_id"]);
      const input = stockAdjustment.parse(req.body);
      const { expected_version } = input;
      let body: { expected_version: number; on_hand?: number; delta?: number };
      if ("seen_on_hand" in input) {
        await checkOnHand(backend, scope, { id, variant }, input.seen_on_hand);
        body = { expected_version, on_hand: input.on_hand };
      } else {
        body = input;
      }
      const path = `/admin/products/${id}/variants/${variant}/stock`;
      const answer = await backend({ path, schema: adjustedStock, scope, method: "PATCH", body });
      res.status(answer.status).json(answer.body);
    },
  };
}
