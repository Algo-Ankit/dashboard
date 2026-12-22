import { z } from "zod";
import { categories, createCategory, editCategory } from "../../shared/api/categories.js";
import { createdRecord, editedRecord, recordId } from "../../shared/api/catalog.js";
import type { createBackendClient } from "../backend/client.js";
import { catalogRoute } from "./catalog-route.js";
import type { SignedIn } from "./order-routes.js";

const undone = editedRecord.extend({ undone: recordId });

export function categoryRoutes(
  backend: ReturnType<typeof createBackendClient>,
  signedIn: SignedIn,
) {
  return [
    catalogRoute(backend, signedIn, {
      method: "get",
      path: "/categories",
      upstream: "/admin/categories",
      answer: categories,
    }),
    catalogRoute(backend, signedIn, {
      method: "post",
      path: "/categories",
      upstream: "/admin/categories",
      body: createCategory,
      answer: createdRecord,
    }),
    catalogRoute(backend, signedIn, {
      method: "patch",
      path: "/categories/:id",
      upstream: (req) => `/admin/categories/${recordId.parse(req.params["id"])}`,
      body: editCategory,
      answer: editedRecord,
    }),
    catalogRoute(backend, signedIn, {
      method: "post",
      path: "/undo/:id",
      upstream: (req) => `/admin/undo/${recordId.parse(req.params["id"])}`,
      body: z.strictObject({}).default({}),
      answer: undone,
    }),
  ];
}
