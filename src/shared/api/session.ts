import { z } from "zod";

export const signInBody = z.strictObject({
  email: z.email(),
  password: z.string().min(1),
});

export const sessionAnswer = z.object({
  email: z.email(),
  store: z.object({ name: z.string(), status: z.string() }),
  storefront_url: z.url().nullable(),
  server_time: z.iso.datetime(),
});
