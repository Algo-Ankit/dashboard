import { z } from "zod";

const MAX_ENTRIES = 20_000;
const id = z.string().min(1);

const orderDetail = z.object({
  order_id: id,
  lines: z.array(
    z.object({
      product_id: id,
      variant_id: id,
      title: z.string(),
      variant_title: z.string(),
      image: z.object({ url: z.url() }).nullable(),
      quantity: z.int().positive(),
      line_total_paise: z.int().nonnegative(),
    }),
  ),
  shipping_address: z.object({ city: z.string() }),
  customer: z.object({ id: id.nullable() }),
  payment_details: z.object({ razorpay_payment_id: z.string(), mode: z.string().nullable() }),
});

const productDetail = z.object({
  id,
  version: z.int().nonnegative(),
  title: z.string(),
  categories: z.array(id),
  media: z.array(z.object({ url: z.url(), type: z.string() })),
  variants: z.array(
    z.object({
      variant_id: id,
      title: z.string(),
      inventory: z.object({ track_inventory: z.boolean() }),
    }),
  ),
});

function orderEntry(input: unknown) {
  const detail = orderDetail.parse(input);
  return {
    key: [detail.order_id],
    data: {
      city: detail.shipping_address.city,
      customer_id: detail.customer.id,
      razorpay_payment_id: detail.payment_details.razorpay_payment_id,
      mode: detail.payment_details.mode,
      lines: detail.lines.map(({ image, ...line }) => ({ ...line, image_url: image?.url ?? null })),
    },
  };
}

function productEntry(input: unknown) {
  const detail = productDetail.parse(input);
  return {
    key: [detail.id, detail.version],
    data: {
      title: detail.title,
      category_ids: detail.categories,
      image_url: detail.media.find((media) => media.type === "image")?.url ?? null,
      variants: detail.variants.map(({ inventory, ...variant }) => ({
        ...variant,
        track_inventory: inventory.track_inventory,
      })),
    },
  };
}

function createCache<Data>(
  limit: number,
  project: (input: unknown) => { key: (string | number)[]; data: Data },
) {
  const entries = new Map<string, Data>();
  return {
    remember(storeId: string, input: unknown): void {
      const { key, data } = project(input);
      const entry = JSON.stringify([storeId, ...key]);
      entries.delete(entry);
      entries.set(entry, data);
      const first = entries.keys().next().value;
      if (entries.size > limit && first !== undefined) entries.delete(first);
    },
    get(storeId: string, detailId: string, version?: number): Data | undefined {
      const key = version === undefined ? [storeId, detailId] : [storeId, detailId, version];
      return entries.get(JSON.stringify(key));
    },
  };
}

export function createDetailMemory(limit = MAX_ENTRIES) {
  z.int().min(1).max(MAX_ENTRIES).parse(limit);
  return { orders: createCache(limit, orderEntry), products: createCache(limit, productEntry) };
}
