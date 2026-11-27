// Sample data so the portal can be designed and demoed before the backend is
// connected. Nothing here is real; replace `seed` with API calls later.

import type {
  Item,
  Member,
  ModifierGroup,
  Offer,
  Order,
  OrderLine,
  PortalState,
  Review,
  Section,
} from "./types";

const MIN = 60_000;
const DAY = 86_400_000;

/** Small deterministic generator so the sample history is stable per load. */
function rng(seedValue: number) {
  let a = seedValue;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Four-digit code the courier shows at collection. */
function courierCode(rand: () => number): string {
  return String(1000 + Math.floor(rand() * 9000));
}

// Sample dishes used only to make up demo orders and history. The restaurant's
// own menu starts empty; add it from Menu → Import menu or by hand.
const sections: Section[] = [
  { id: "sec-burgers", name: "Burgers", prepMinutes: 20 },
  { id: "sec-sides", name: "Sides", prepMinutes: 12 },
  { id: "sec-drinks", name: "Drinks", prepMinutes: 5 },
];

const modifierGroups: ModifierGroup[] = [
  {
    id: "mod-extras",
    name: "Burger add-ons",
    required: false,
    options: [
      { id: "opt-cheese", name: "Extra cheese", price: 100, available: true },
      { id: "opt-bacon", name: "Bacon", price: 150, available: true },
      { id: "opt-egg", name: "Fried egg", price: 100, available: true },
    ],
  },
  {
    id: "mod-size",
    name: "Size",
    required: true,
    options: [
      { id: "opt-regular", name: "Regular", price: 0, available: true },
      { id: "opt-large", name: "Large", price: 100, available: true },
    ],
  },
];

function item(
  id: string,
  sectionId: string,
  name: string,
  description: string,
  price: number,
  extra: Partial<Item> = {},
): Item {
  return {
    id,
    sectionId,
    name,
    description,
    price,
    available: true,
    unavailableUntil: null,
    popular: false,
    modifierGroupIds: [],
    ...extra,
  };
}

const items: Item[] = [
  item("it-classic", "sec-burgers", "Classic Beef Burger", "Beef patty, lettuce, tomato, house sauce", 800, {
    popular: true,
    modifierGroupIds: ["mod-extras"],
  }),
  item("it-cheese", "sec-burgers", "Double Cheese Burger", "Two patties, cheddar, pickles", 1000, {
    popular: true,
    modifierGroupIds: ["mod-extras"],
  }),
  item("it-chicken", "sec-burgers", "Crispy Chicken Burger", "Fried chicken fillet, slaw, mayo", 900, {
    modifierGroupIds: ["mod-extras"],
  }),
  item("it-veg", "sec-burgers", "Veggie Burger", "Chickpea patty, avocado, tomato relish", 750, {
    available: false,
  }),
  item("it-fries", "sec-sides", "Fries", "Hand-cut, sea salt", 300, {
    popular: true,
    modifierGroupIds: ["mod-size"],
  }),
  item("it-rings", "sec-sides", "Onion Rings", "Beer-battered, six pieces", 350),
  item("it-wings", "sec-sides", "Chicken Wings", "Six wings, peri-peri glaze", 600),
  item("it-coke", "sec-drinks", "Coke 330ml", "Can", 200),
  item("it-water", "sec-drinks", "Still Water 500ml", "Bottle", 100),
  item("it-shake", "sec-drinks", "Vanilla Milkshake", "Made to order", 400, {
    modifierGroupIds: ["mod-size"],
  }),
];

const customers = [
  "Tariro M.",
  "Farai C.",
  "Rudo N.",
  "Kuda S.",
  "Chipo D.",
  "Tendai K.",
  "Nyasha G.",
  "Tatenda B.",
  "Ruva P.",
  "Simba Z.",
];

function buildLines(
  rand: () => number,
  catalog: Item[] = items,
  groups: ModifierGroup[] = modifierGroups,
): OrderLine[] {
  const count = 1 + Math.floor(rand() * 3);
  const picked = new Map<string, OrderLine>();
  for (let i = 0; i < count; i++) {
    const it = catalog[Math.floor(rand() * catalog.length)];
    const existing = picked.get(it.id);
    if (existing) {
      existing.qty += 1;
      continue;
    }
    const mods: string[] = [];
    let price = it.price;
    for (const gid of it.modifierGroupIds) {
      const group = groups.find((g) => g.id === gid);
      if (!group) continue;
      if (group.required || rand() < 0.35) {
        const opt = group.options[Math.floor(rand() * group.options.length)];
        mods.push(opt.name);
        price += opt.price;
      }
    }
    picked.set(it.id, {
      itemId: it.id,
      name: it.name,
      qty: 1 + (rand() < 0.25 ? 1 : 0),
      unitPrice: price,
      modifiers: mods,
    });
  }
  return [...picked.values()];
}

export function targetPrep(lines: OrderLine[], secs: Section[], allItems: Item[], busyExtra: number): number {
  let max = 0;
  for (const line of lines) {
    const it = allItems.find((i) => i.id === line.itemId);
    const sec = secs.find((s) => s.id === it?.sectionId);
    if (sec && sec.prepMinutes > max) max = sec.prepMinutes;
  }
  // Nothing matched a section (e.g. sample dishes before the menu is set up): use a typical time.
  return (max || 15) + busyExtra;
}

function lineTotal(lines: OrderLine[]): number {
  return lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

export function makeIncomingOrder(state: PortalState, now: number): Order {
  const rand = rng(now % 2147483647);
  // Test orders use the restaurant's own menu once it has dishes on sale.
  const onSale = state.items.filter((i) => i.available);
  const lines = onSale.length > 0 ? buildLines(rand, onSale, state.modifierGroups) : buildLines(rand);
  return {
    id: `ord-${state.nextOrderNumber}`,
    number: String(state.nextOrderNumber),
    status: "new",
    customerName: customers[Math.floor(rand() * customers.length)],
    courierCode: courierCode(rand),
    lines,
    total: lineTotal(lines),
    note: rand() < 0.3 ? "No onions please" : undefined,
    placedAt: now,
    prepMinutes: targetPrep(lines, state.sections, state.items, state.busyExtra),
    events: [{ type: "placed", at: now }],
  };
}

export interface MenuSnapshot {
  sections: Section[];
  items: Item[];
  modifierGroups: ModifierGroup[];
}

/**
 * Made-up orders (30 days of history plus a few live ones) and reviews. They
 * use the restaurant's own dishes when its menu has any on sale, otherwise a
 * small built-in sample so the screens are not empty before a menu exists.
 */
export function sampleActivity(
  now: number,
  menu?: MenuSnapshot,
): { orders: Order[]; reviews: Review[]; nextOrderNumber: number } {
  const own = menu?.items.filter((i) => i.available && i.price > 0) ?? [];
  const catalog = own.length > 0 ? own : items;
  const groups = own.length > 0 ? menu!.modifierGroups : modifierGroups;
  const secs = own.length > 0 ? menu!.sections : sections;
  const rand = rng(548);
  const orders: Order[] = [];
  let number = 305000;

  // Thirty days of closed orders for history and insights.
  for (let d = 30; d >= 0; d--) {
    const dayStart = new Date(now - d * DAY);
    dayStart.setHours(10, 0, 0, 0);
    const weekend = [0, 5, 6].includes(dayStart.getDay());
    const count = 5 + Math.floor(rand() * 7) + (weekend ? 5 : 0);
    for (let i = 0; i < count; i++) {
      const placedAt = dayStart.getTime() + Math.floor(rand() * 10.5 * 60) * MIN;
      const lines = buildLines(rand, catalog, groups);
      const prepMinutes = targetPrep(lines, secs, catalog, 0);
      const roll = rand();
      number += 1 + Math.floor(rand() * 4);
      // Only orders that would already be finished belong in the past.
      if (placedAt + (prepMinutes * 1.4 + 15) * MIN > now) continue;
      const base = {
        id: `ord-${number}`,
        number: String(number),
        customerName: customers[Math.floor(rand() * customers.length)],
        courierCode: courierCode(rand),
        lines,
        total: lineTotal(lines),
        placedAt,
        prepMinutes,
      };
      if (roll < 0.04) {
        const at = placedAt + 2 * MIN;
        orders.push({
          ...base,
          status: "declined",
          closedAt: at,
          reason: rand() < 0.5 ? "Item out of stock" : "Kitchen too busy",
          events: [
            { type: "placed", at: placedAt },
            { type: "declined", at },
          ],
        });
      } else if (roll < 0.09) {
        const acceptedAt = placedAt + 2 * MIN;
        const at = acceptedAt + 6 * MIN;
        orders.push({
          ...base,
          status: "canceled",
          acceptedAt,
          closedAt: at,
          reason: rand() < 0.5 ? "Customer canceled" : "No courier available",
          events: [
            { type: "placed", at: placedAt },
            { type: "accepted", at: acceptedAt },
            { type: "canceled", at },
          ],
        });
      } else {
        const acceptedAt = placedAt + (1 + Math.floor(rand() * 3)) * MIN;
        const readyAt = acceptedAt + Math.round(prepMinutes * (0.6 + rand() * 0.65)) * MIN;
        const closedAt = readyAt + (2 + Math.floor(rand() * 8)) * MIN;
        orders.push({
          ...base,
          status: "completed",
          acceptedAt,
          readyAt,
          closedAt,
          events: [
            { type: "placed", at: placedAt },
            { type: "accepted", at: acceptedAt },
            { type: "ready", at: readyAt },
            { type: "handed_over", at: closedAt },
          ],
        });
      }
    }
  }

  // A few live orders so the board is not empty on first load.
  const live = (
    status: "new" | "preparing" | "ready",
    placedAgo: number,
    acceptedAgo?: number,
    readyAgo?: number,
  ): Order => {
    number += 2;
    const lines = buildLines(rand, catalog, groups);
    const placedAt = now - placedAgo * MIN;
    const order: Order = {
      id: `ord-${number}`,
      number: String(number),
      status,
      customerName: customers[Math.floor(rand() * customers.length)],
      courierCode: courierCode(rand),
      lines,
      total: lineTotal(lines),
      placedAt,
      prepMinutes: targetPrep(lines, secs, catalog, 0),
      events: [{ type: "placed", at: placedAt }],
    };
    if (acceptedAgo !== undefined) {
      order.acceptedAt = now - acceptedAgo * MIN;
      order.events.push({ type: "accepted", at: order.acceptedAt });
    }
    if (readyAgo !== undefined) {
      order.readyAt = now - readyAgo * MIN;
      order.events.push({ type: "ready", at: order.readyAt });
    }
    return order;
  };
  orders.push(live("new", 1));
  orders.push(live("preparing", 9, 8));
  orders.push(live("preparing", 24, 22));
  orders.push(live("ready", 21, 20, 3));
  orders[orders.length - 4].note = "Please ring the bell, gate is locked";

  const reviewRand = rng(77);
  const comments = ["", "", "Hot and on time.", "Tasty, will order again.", "Food was a bit cold.", "Delicious!", "Generous portions.", ""];
  const reviews: Review[] = orders
    .filter((o) => o.status === "completed" && reviewRand() < 0.14)
    .map((o) => {
      const roll = reviewRand();
      const rating = (roll < 0.55 ? 5 : roll < 0.8 ? 4 : roll < 0.9 ? 3 : roll < 0.96 ? 2 : 1) as Review["rating"];
      return {
        id: `rev-${o.id}`,
        orderId: o.id,
        orderNumber: o.number,
        rating,
        comment: rating >= 4 || rating === 3 ? comments[Math.floor(reviewRand() * comments.length)] : "Order arrived late.",
        at: (o.closedAt ?? o.placedAt) + 40 * MIN,
      };
    })
    .filter((r) => r.at < now);

  return { orders, reviews, nextOrderNumber: number + 3 };
}

export function seed(now: number): PortalState {
  const { orders, reviews, nextOrderNumber } = sampleActivity(now);

  const team: Member[] = [
    { id: "m-1", name: "Alpha", position: "Owner", email: "alpha@example.com", role: "owner", blocked: false, joinedAt: now - 400 * DAY },
    { id: "m-2", name: "Tenda", position: "Co-owner", email: "tenda@example.com", role: "owner", blocked: false, joinedAt: now - 380 * DAY },
    { id: "m-3", name: "Rumbi", position: "Shift manager", email: "rumbi@example.com", role: "manager", blocked: false, joinedAt: now - 210 * DAY },
    { id: "m-4", name: "Blessing", position: "Kitchen", email: "blessing@example.com", role: "staff", blocked: false, joinedAt: now - 90 * DAY },
    { id: "m-5", name: "Tapiwa", position: "Front counter", email: "tapiwa@example.com", role: "staff", blocked: true, joinedAt: now - 300 * DAY },
  ];

  const offers: Offer[] = [
    {
      id: "of-1",
      title: "Burger Week",
      description: "Featured in the Offers row on the app home screen for seven days.",
      endsAt: now + 9 * DAY,
      minPercent: 10,
      joined: false,
      percent: 15,
      itemIds: [],
    },
    {
      id: "of-2",
      title: "Lunch Deals",
      description: "Weekday discounts between 11:00 and 14:00.",
      endsAt: now + 23 * DAY,
      minPercent: 5,
      joined: false,
      percent: 10,
      itemIds: [],
    },
  ];

  return {
    vendor: { name: "Test Restaurant", status: "open", pausedUntil: null },
    profile: {
      logo: null,
      headerImage: null,
      address: "32 Arcturus Road, Harare, Zimbabwe",
      phone: "+263 77 000 0000",
      email: "restaurant@example.com",
      courierNote: "",
      commissionPercent: 0,
      taxMode: "marketplace",
      taxPercent: 15,
      legalName: "",
      registrationNumber: "",
      taxNumber: "",
    },
    reviews,
    sections: [],
    items: [],
    modifierGroups: [],
    orders,
    team,
    offers,
    schedule: Array.from({ length: 7 }, (_, i) => ({
      closed: false,
      open: i === 6 ? "11:00" : "08:00",
      close: "21:00",
    })),
    unpublished: [],
    busyExtra: 0,
    muted: false,
    showGuide: true,
    nextOrderNumber,
  };
}
