import { z } from "zod";
import { inventoryAnswer } from "./inventory.js";
import { orderItem } from "./orders.js";

const count = z.int().nonnegative();
const amount = count.nullable();

export const homeAnswer = z.object({
  server_time: z.iso.datetime(),
  to_pack: z.object({ count, value_paise: count, late_count: count }),
  today: z.object({
    sales_paise: amount,
    orders: amount,
    average_order_paise: amount,
    same_time_yesterday_paise: amount,
    hourly: z
      .array(
        z.object({ hour: z.int().min(0).max(23), today_paise: amount, yesterday_paise: amount }),
      )
      .length(24),
  }),
  last_7_days: z.object({
    sales_paise: amount,
    previous_paise: amount,
    days: z
      .array(z.object({ date: z.iso.date(), sales_paise: amount, previous_paise: amount }))
      .length(7),
  }),
  on_the_way: z.object({ parcels: amount }),
  running_out: inventoryAnswer.shape.items.nullable(),
  pack_first: z.array(orderItem).max(3).nullable(),
  best_sellers: z
    .array(
      z.object({
        product_id: z.string(),
        title: z.string(),
        image_url: z.url().nullable(),
        units: count,
        sales_paise: count,
      }),
    )
    .nullable(),
  delivery_charge_missing: z.boolean(),
});
