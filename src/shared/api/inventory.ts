import { z } from "zod";
import { editedRecord, recordId, variantId, version } from "./catalog.js";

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
  z
    .strictObject({ expected_version: version, on_hand: onHand, seen_on_hand: onHand })
    .refine(({ on_hand, seen_on_hand }) => on_hand !== seen_on_hand),
]);

export const adjustedStock = editedRecord.extend({
  variant_id: variantId,
  on_hand: onHand,
  reserved: z.int().nonnegative(),
  available: z.int(),
  track_inventory: z.boolean(),
  allow_backorder: z.boolean(),
});

export const inventoryAnswer = z.object({
  items: z.array(
    z.object({
      product_id: recordId,
      product_title: z.string(),
      variant_id: variantId,
      variant_title: z.string(),
      sku: z.string().nullable(),
      image_url: z.url().nullable(),
      track_inventory: z.boolean(),
      on_hand: z.int().nonnegative(),
      reserved: z.int().nonnegative(),
      available: z.int(),
      version,
      units_7d: z.int().nonnegative().nullable(),
      sold_not_packed: z.int().nonnegative().nullable(),
    }),
  ),
  server_time: z.iso.datetime(),
});
