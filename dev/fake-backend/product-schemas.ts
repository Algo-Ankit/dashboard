import { z } from "zod";
import { ref, variantId, versionNumber } from "./catalog-helpers.ts";
import { listFields } from "./http.ts";

const productStatus = z.enum(["draft", "active", "archived"]);
const optionName = z
  .string()
  .max(30)
  .regex(/^[a-z][a-z0-9_]*$/);
const optionValue = z
  .string()
  .trim()
  .min(1)
  .transform((value) => value.toLowerCase());
const options = z.record(optionName, optionValue);
const sku = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._/-]+$/);
const title = z.string().trim().min(1).max(200);
const price = z.int().min(0).max(100_000_000);
const onHand = z.int().min(0).max(1_000_000);
const variant = {
  sku: sku.nullable(),
  title: title.max(100),
  options,
  price_paise: price,
  compare_at_price_paise: price.nullable(),
  is_active: z.boolean(),
};
const createVariant = z.strictObject({
  ...variant,
  variant_id: variantId,
  sku: sku.optional(),
  compare_at_price_paise: variant.compare_at_price_paise.optional(),
  is_active: variant.is_active.optional(),
});
const media = z.strictObject({
  url: z.url({ protocol: /^https$/ }).max(2048),
  alt_text: z.string().trim().min(1).max(200).optional(),
  type: z.string().min(1).optional(),
});
const fields = {
  title,
  description: z.string().max(5000).optional(),
  categories: z.array(ref).max(20).optional(),
  attributes: z
    .array(
      z.strictObject({
        key: z
          .string()
          .max(50)
          .regex(/^[a-z][a-z0-9_]*$/),
        value: z.union([
          z.string().trim().min(1).max(200),
          z.number().min(-1_000_000_000).max(1_000_000_000),
          z.boolean(),
        ]),
        unit: z.string().trim().min(1).max(20).optional(),
      }),
    )
    .max(50)
    .optional(),
  option_definitions: z
    .array(
      z.strictObject({
        name: optionName,
        values: z.array(optionValue).min(1).max(50),
      }),
    )
    .max(5)
    .optional(),
  media: z.array(media).max(20).optional(),
};
const stockFlags = {
  expected_version: versionNumber,
  track_inventory: z.boolean().optional(),
  allow_backorder: z.boolean().optional(),
};

export const productQuery = z.strictObject({
  ...listFields,
  status: productStatus.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  category_id: ref.optional(),
});
export const productParam = z.object({ id: ref });
export const variantParam = productParam.extend({ variant_id: variantId });
export const createProductBody = z.strictObject({
  ...fields,
  variants: z.array(createVariant).min(1).max(100),
});
export const editProductBody = z.strictObject({
  ...fields,
  title: title.optional(),
  status: z.enum(["active", "draft"]).optional(),
  expected_version: versionNumber,
});
export const saveVariantBody = z.strictObject({ ...variant, expected_version: versionNumber });
export const stockBody = z.union([
  z.strictObject({ ...stockFlags, on_hand: onHand }),
  z.strictObject({
    ...stockFlags,
    delta: z
      .int()
      .min(-1_000_000)
      .max(1_000_000)
      .refine((delta) => delta !== 0),
  }),
  z
    .strictObject(stockFlags)
    .refine((body) => body.track_inventory !== undefined || body.allow_backorder !== undefined),
]);
export const archiveQuery = z.strictObject({
  expected_version: z.string().regex(/^\d+$/).transform(Number).pipe(versionNumber),
});
