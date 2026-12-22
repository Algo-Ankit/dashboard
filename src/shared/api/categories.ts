import { z } from "zod";
import { recordId, version } from "./catalog.js";

const name = z.string().trim().min(1).max(100);
const slug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const createCategory = z.strictObject({
  name,
  slug: slug.optional(),
  parent_category_id: recordId.optional(),
});
export const editCategory = z.strictObject({
  name: name.optional(),
  parent_category_id: recordId.nullable().optional(),
  is_active: z.boolean().optional(),
  expected_version: version,
});
export const categories = z.object({
  categories: z.array(
    z.object({
      id: recordId,
      name: z.string(),
      slug: z.string(),
      parent_category_id: recordId.nullable(),
      is_active: z.boolean(),
      visible: z.boolean(),
      version,
      product_count: z.int().nonnegative(),
    }),
  ),
});
