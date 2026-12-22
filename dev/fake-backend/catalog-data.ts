export interface Inventory {
  track_inventory: boolean;
  allow_backorder: boolean;
  on_hand: number;
  reserved: number;
  available: number;
}

export interface Variant {
  variant_id: string;
  sku: string | null;
  title: string;
  options: Record<string, string>;
  price_paise: number;
  compare_at_price_paise: number | null;
  is_active: boolean;
  inventory: Inventory;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  status: "draft" | "active" | "archived";
  is_deleted: boolean;
  version: number;
  categories: string[];
  attributes: { key: string; value: string | number | boolean; unit: string | null }[];
  option_definitions: { name: string; values: string[] }[];
  variants: Variant[];
  media: {
    media_id: string;
    url: string;
    type: string;
    alt_text: string | null;
    position: number | null;
  }[];
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parent_category_id: string | null;
  is_active: boolean;
  version: number;
}

export interface LedgerEntry {
  reverse: (() => number) | null;
  undone: boolean;
}

export interface Shipping {
  flat_rate_paise: number;
  free_above_paise: number | null;
}

export function sampleProduct(id: string, at: string): Product {
  return {
    id,
    title: "Cotton basket",
    slug: "cotton-basket",
    description: "",
    status: "active",
    is_deleted: false,
    version: 1,
    categories: [],
    attributes: [],
    option_definitions: [],
    variants: [
      {
        variant_id: "natural",
        sku: "BASKET-NATURAL",
        title: "Natural",
        options: {},
        price_paise: 49_900,
        compare_at_price_paise: null,
        is_active: true,
        inventory: {
          track_inventory: true,
          allow_backorder: false,
          on_hand: 12,
          reserved: 2,
          available: 10,
        },
      },
    ],
    media: [],
    created_at: at,
    updated_at: at,
  };
}
