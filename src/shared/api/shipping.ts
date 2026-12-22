import { z } from "zod";

export const shippingCharge = z.strictObject({
  flat_rate_paise: z.int().min(0).max(1_000_000),
  free_above_paise: z.int().min(1).max(100_000_000).nullable(),
});
