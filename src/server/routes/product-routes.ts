import type { Request } from "express";
import {
  archiveQuery,
  createdRecord,
  createProduct,
  editedRecord,
  editProduct,
  recordId,
  savedVariant,
  saveVariant,
  variantId,
} from "../../shared/api/catalog.js";
import { productDetailFor } from "../backend/catalog.js";
import type { createBackendClient } from "../backend/client.js";
import { catalogRoute } from "./catalog-route.js";
import type { SignedIn } from "./order-routes.js";

function productPath(req: Request): string {
  return `/admin/products/${recordId.parse(req.params["id"])}`;
}

export function productRoutes(backend: ReturnType<typeof createBackendClient>, signedIn: SignedIn) {
  return [
    catalogRoute(backend, signedIn, {
      method: "post",
      path: "/products",
      upstream: "/admin/products",
      body: createProduct,
      answer: createdRecord,
    }),
    catalogRoute(backend, signedIn, {
      method: "get",
      path: "/products/:id",
      upstream: productPath,
      answer: (req) => productDetailFor(recordId.parse(req.params["id"])),
    }),
    catalogRoute(backend, signedIn, {
      method: "patch",
      path: "/products/:id",
      upstream: productPath,
      body: editProduct,
      answer: editedRecord,
    }),
    catalogRoute(backend, signedIn, {
      method: "delete",
      path: "/products/:id",
      upstream: productPath,
      noBody: true,
      query: (req) => new URLSearchParams(archiveQuery.parse(req.query)),
      answer: editedRecord,
    }),
    catalogRoute(backend, signedIn, {
      method: "put",
      path: "/products/:id/variants/:variant_id",
      upstream: (req) =>
        `${productPath(req)}/variants/${variantId.parse(req.params["variant_id"])}`,
      body: saveVariant,
      answer: savedVariant,
    }),
  ];
}
