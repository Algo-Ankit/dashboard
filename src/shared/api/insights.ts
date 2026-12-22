import { z } from "zod";

const count = z.int().nonnegative();
const instant = z.iso.datetime();

export const insightsQuery = z.strictObject({ range: z.enum(["today", "7d", "30d"]) });

export const insightsAnswer = z.object({
  server_time: instant,
  from: instant,
  to: instant,
  orders: count.nullable(),
  sales_paise: count.nullable(),
  heatmap: z
    .array(
      z.object({
        weekday: z.int().min(0).max(6),
        hour: z.int().min(0).max(23),
        orders: count,
      }),
    )
    .nullable(),
  customers: z.object({ new_orders: count, repeat_orders: count }).nullable(),
  cities: z.array(z.object({ city: z.string(), orders: count })).nullable(),
  products: z
    .array(
      z.object({
        product_id: z.string(),
        variant_id: z.string(),
        title: z.string(),
        variant_title: z.string(),
        image_url: z.url().nullable(),
        units: count,
        sales_paise: count,
        available: z.int(),
        units_7d: count,
        verdict: z.enum(["restock", "keep", "reduce_price"]),
      }),
    )
    .nullable(),
});
