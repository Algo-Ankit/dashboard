import { z } from "zod";
import type { Auth } from "./auth.ts";
import { empty, parse, type Register } from "./http.ts";

const route = "/admin/settings/shipping";
const charge = z.strictObject({
  flat_rate_paise: z.int().min(0).max(1_000_000),
  free_above_paise: z.int().min(1).max(100_000_000).nullable(),
});

export function mountShipping(register: Register, auth: Auth): void {
  register("get", route, (req, res) => {
    const { shop } = auth.scoped(req);
    parse(empty, req.query, "query");
    res.json({ shipping: shop.shipping });
  });
  register("put", route, (req, res) => {
    const { shop } = auth.scoped(req, true);
    parse(empty, req.query, "query");
    shop.shipping = parse(charge, req.body, "body");
    res.json({ shipping: shop.shipping });
  });
}
