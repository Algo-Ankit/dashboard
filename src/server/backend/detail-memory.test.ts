import { describe, expect, it } from "vitest";
import { createDetailMemory } from "./detail-memory.js";

const order = {
  order_id: "same-id",
  customer: { id: "sample-customer", name: "Private name", phone: "Private phone" },
  shipping_address: { city: "Pune", line1: "Private street", full_name: "Private name" },
  payment_details: {
    razorpay_order_id: "rzp-order",
    razorpay_payment_id: "pay_sample",
    mode: null,
  },
  lines: [
    {
      product_id: "product",
      variant_id: "variant",
      title: "Basket",
      variant_title: "Woven",
      quantity: 1,
      line_total_paise: 2501,
      image: { url: "https://images.example/basket.jpg", alt_text: null },
      sku: "sample",
      stock_committed_quantity: 1,
    },
  ],
};
const product = {
  id: "same-id",
  title: "Basket",
  version: 2,
  categories: ["category"],
  media: [{ url: "https://images.example/basket.jpg", type: "image", position: 1 }],
  variants: [
    {
      variant_id: "variant",
      title: "Woven",
      inventory: { track_inventory: true, on_hand: 7, reserved: 3 },
    },
  ],
};

describe("detail memory", () => {
  it("keeps a product the backend has never changed, which is at version 0", () => {
    const memory = createDetailMemory();
    memory.products.remember("store-one", { ...product, version: 0 });
    expect(memory.products.get("store-one", product.id, 0)).toMatchObject({ title: "Basket" });
  });

  it("isolates equal identifiers in two stores and retains only the detail projection", () => {
    const memory = createDetailMemory();
    memory.orders.remember("store-one", order);
    memory.orders.remember("store-two", { ...order, shipping_address: { city: "Bengaluru" } });
    memory.products.remember("store-one", product);
    memory.products.remember("store-two", { ...product, title: "Bowl", categories: [] });

    expect(memory.orders.get("store-one", order.order_id)).toEqual({
      customer_id: "sample-customer",
      city: "Pune",
      razorpay_payment_id: "pay_sample",
      mode: null,
      lines: [
        {
          product_id: "product",
          variant_id: "variant",
          title: "Basket",
          variant_title: "Woven",
          quantity: 1,
          line_total_paise: 2501,
          image_url: "https://images.example/basket.jpg",
        },
      ],
    });
    expect(memory.orders.get("store-two", order.order_id)?.city).toBe("Bengaluru");
    expect(memory.orders.get("store-three", order.order_id)).toBeUndefined();
    expect(memory.products.get("store-one", product.id, product.version)).toEqual({
      title: "Basket",
      category_ids: ["category"],
      image_url: "https://images.example/basket.jpg",
      variants: [{ variant_id: "variant", title: "Woven", track_inventory: true }],
    });
    expect(memory.products.get("store-two", product.id, product.version)?.title).toBe("Bowl");
    expect(memory.products.get("store-one", product.id, product.version + 1)).toBeUndefined();
  });

  it("evicts oldest entries across stores at the configured limit", () => {
    const memory = createDetailMemory(1);
    memory.orders.remember("store-one", order);
    memory.orders.remember("store-two", order);
    memory.products.remember("store-two", product);
    memory.products.remember("store-two", { ...product, version: 3 });
    expect(memory.orders.get("store-one", order.order_id)).toBeUndefined();
    expect(memory.orders.get("store-two", order.order_id)).toBeDefined();
    expect(memory.products.get("store-two", product.id, 2)).toBeUndefined();
    expect(memory.products.get("store-two", product.id, 3)).toBeDefined();
  });
});
