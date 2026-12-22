import { z } from "zod";
import { editedRecord, variantId, version } from "./catalog.js";

const onHand = z.int().min(0).max(1_000_000);
export const stockAdjustment = z.union([
  z.strictObject({
    expected_version: version,
    delta: z
      .int()
      .min(-1_000_000)
      .max(1_000_000)
      .refine((delta) => delta !== 0),
  }),
  z.strictObject({ expected_version: version, on_hand: onHand, seen_on_hand: onHand }),
]);

export const adjustedStock = editedRecord.extend({
  variant_id: variantId,
  on_hand: onHand,
  reserved: z.int().nonnegative(),
  available: z.int(),
  track_inventory: z.boolean(),
  allow_backorder: z.boolean(),
});
