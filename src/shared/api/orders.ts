import { z } from "zod";

export const ordersSummaryAnswer = z.object({
  to_pack: z.int().nonnegative(),
  late: z.int().nonnegative(),
  waiting_paise: z.int().nonnegative(),
  refunds: z.int().nonnegative(),
  server_time: z.iso.datetime(),
});
