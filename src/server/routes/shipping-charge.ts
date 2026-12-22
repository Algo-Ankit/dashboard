import { z } from "zod";
import { shippingCharge } from "../../shared/api/shipping.js";
import type { createBackendClient } from "../backend/client.js";
import type { SignedIn } from "./order-routes.js";
import type { Route } from "./route.js";

const path = "/shipping/charge";
const backendPath = "/admin/settings/shipping";
const saved = z.object({ shipping: shippingCharge });
const current = z.object({ shipping: shippingCharge.nullable() });

export function shippingChargeRoutes(
  backend: ReturnType<typeof createBackendClient>,
  signedIn: SignedIn,
): Route[] {
  return [
    {
      method: "get",
      path,
      async handle(req, res) {
        const { scope } = await signedIn(req);
        const answer = await backend({ path: backendPath, schema: current, scope });
        res.status(answer.status).json(answer.body);
      },
    },
    {
      method: "put",
      path,
      async handle(req, res) {
        const { scope } = await signedIn(req);
        const body = shippingCharge.parse(req.body);
        const answer = await backend({
          path: backendPath,
          schema: saved,
          scope,
          method: "PUT",
          body,
        });
        res.status(answer.status).json(answer.body);
      },
    },
  ];
}
