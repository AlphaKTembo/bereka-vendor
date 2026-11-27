// Shapes shared by the menu-photo reader (server) and the review screen (client).

export interface ReadItem {
  name: string;
  description: string;
  /** Price in dollars as printed, or null when the photo shows none. */
  price: number | null;
  /** True when the reader could not read this entry with confidence. */
  unsure: boolean;
  /** From a catalog file: picture URL, product code, hidden flag and attached add-on groups. */
  image?: string;
  sku?: string;
  hidden?: boolean;
  addOnKeys?: string[];
}

export interface ReadAddOnGroup {
  key: string;
  name: string;
  required: boolean;
  multiSelect: boolean;
  options: { key: string; name: string; /** dollars */ price: number; isDefault: boolean }[];
}

export interface ReadSection {
  name: string;
  items: ReadItem[];
}

export interface ReadMenuResult {
  sections: ReadSection[];
  /** Add-on groups referenced by items' addOnKeys (catalog files only). */
  addOns?: ReadAddOnGroup[];
}

export type ReadMenuError =
  | "not_configured"
  | "bad_request"
  | "unreadable"
  | "busy"
  | "failed";

export const MAX_PHOTOS = 4;

/** Clearly-labelled stand-in so the review step can be tried without the reader. */
export const SAMPLE_RESULT: ReadMenuResult = {
  sections: [
    {
      name: "Burgers",
      items: [
        { name: "BBQ Bacon Burger", description: "Beef patty, bacon, BBQ sauce, onion rings", price: 11, unsure: false },
        { name: "Classic Beef Burger", description: "Beef patty, lettuce, tomato, house sauce", price: 8, unsure: false },
        { name: "Mushroom Swiss Burger", description: "", price: null, unsure: true },
      ],
    },
    {
      name: "Wraps",
      items: [
        { name: "Grilled Chicken Wrap", description: "Chicken, avocado, salsa", price: 7.5, unsure: false },
        { name: "Falafel Wrap", description: "Hummus, pickles, tahini", price: 6.5, unsure: false },
      ],
    },
    {
      name: "Drinks",
      items: [
        { name: "Fresh Orange Juice", description: "", price: 3, unsure: false },
        { name: "Iced Tea", description: "Lemon or peach", price: 2.5, unsure: true },
      ],
    },
  ],
};
