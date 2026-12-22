import { z } from "zod";

export const recordId = z
  .string()
  .regex(/^[a-f\d]{24}$/i)
  .toLowerCase();
export const variantId = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const version = z.int().min(0).max(1_000_000_000);
const productStatus = z.enum(["draft", "active", "archived"]);
export const productListQuery = z.strictObject({
  status: productStatus.optional(),
  q: z
    .string()
    .max(200)
    .transform((raw) => raw.normalize("NFC").trim())
    .pipe(z.string().min(1).max(100))
    .optional(),
  category_id: recordId.optional(),
  cursor: z.string().min(1).max(512).optional(),
});
const title = z.string().trim().min(1).max(200);
const optionName = z
  .string()
  .max(30)
  .regex(/^[a-z][a-z0-9_]*$/);
const optionValue = z.string().trim().min(1).max(50).toLowerCase();
const optionDefinition = z.object({ name: z.string(), values: z.array(z.string()) });
const attributeValue = z.union([
  z.string().trim().min(1).max(200),
  z.number().min(-1e9).max(1e9),
  z.boolean(),
]);
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const price = z.int().min(0).max(100_000_000);
const variantFields = {
  title: z.string().trim().min(1).max(100),
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._/-]+$/),
  options: z.record(optionName, optionValue).refine((options) => Object.keys(options).length <= 5),
  price_paise: price,
  compare_at_price_paise: price.nullable(),
  is_active: z.boolean(),
};
const productFields = {
  title,
  description: z.string().max(5000).optional(),
  categories: z.array(recordId).max(20).optional(),
  attributes: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
        value: attributeValue,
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
  media: z
    .array(
      z.strictObject({
        url: httpsUrl,
        alt_text: z.string().trim().min(1).max(200).optional(),
        type: z.enum(["image", "video"]).optional(),
      }),
    )
    .max(20)
    .optional(),
};
const newVariant = z.strictObject({
  ...variantFields,
  variant_id: variantId,
  sku: variantFields.sku.optional(),
  compare_at_price_paise: variantFields.compare_at_price_paise.optional(),
  is_active: variantFields.is_active.optional(),
});

export const createProduct = z.strictObject({
  ...productFields,
  variants: z.array(newVariant).min(1).max(100),
});
export const editProduct = z.strictObject({
  ...productFields,
  title: title.optional(),
  status: z.enum(["draft", "active"]).optional(),
  expected_version: version,
});
export const saveVariant = z.strictObject({
  ...variantFields,
  sku: variantFields.sku.nullable(),
  expected_version: version,
});
export const archiveQuery = z.strictObject({ expected_version: z.string().regex(/^\d{1,9}$/) });
export const editedRecord = z.object({ version, ledger_entry_id: recordId });
export const createdRecord = editedRecord.extend({ id: recordId, slug: z.string() });
export const savedVariant = editedRecord.extend({ variant_id: variantId, listed: z.boolean() });

const detailVariant = z.object({
  variant_id: variantId,
  sku: z.string().nullable(),
  title: z.string(),
  options: z.record(z.string(), z.string()),
  price_paise: price,
  compare_at_price_paise: price.nullable(),
  is_active: z.boolean(),
  inventory: z.object({
    track_inventory: z.boolean(),
    allow_backorder: z.boolean(),
    on_hand: z.int().nonnegative(),
    reserved: z.int().nonnegative(),
    available: z.int(),
  }),
});

export const productDetail = z.object({
  id: recordId,
  title: z.string(),
  slug: z.string(),
  description: z.string(),
  status: productStatus,
  is_deleted: z.boolean(),
  version,
  categories: z.array(recordId),
  attributes: z.array(
    z.object({
      key: z.string(),
      value: z.union([z.string(), z.number(), z.boolean()]),
      unit: z.string().nullable(),
    }),
  ),
  option_definitions: z.array(optionDefinition),
  variants: z.array(detailVariant),
  media: z.array(
    z.object({
      media_id: z.string(),
      url: z.url(),
      type: z.string(),
      alt_text: z.string().nullable(),
      position: z.int().nullable(),
    }),
  ),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});

const listVariant = detailVariant
  .pick({ variant_id: true, sku: true, price_paise: true, is_active: true })
  .extend(
    detailVariant.shape.inventory.pick({ on_hand: true, reserved: true, available: true }).shape,
  );
const productRow = productDetail
  .pick({ id: true, title: true, slug: true, status: true, version: true })
  .extend({ variants: z.array(listVariant).max(100) });
export const productPage = z.object({
  items: z.array(productRow).max(50),
  next_cursor: z.string().min(1).nullable(),
});

export const productListAnswer = productPage.extend({
  items: z.array(
    productRow.extend({
      image_url: z.url().nullable(),
      category_ids: z.array(recordId),
      units_7d: z.int().nonnegative().nullable(),
      variants: z.array(listVariant.extend({ title: z.string(), track_inventory: z.boolean() })),
    }),
  ),
});
