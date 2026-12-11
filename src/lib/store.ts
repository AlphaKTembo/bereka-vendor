"use client";

// In-memory store standing in for the backend. Every screen reads through
// `usePortal` and writes through the action functions below, so swapping in
// real API calls later means changing this file, not the screens.

import { useSyncExternalStore } from "react";
import { makeIncomingOrder, sampleActivity, seed } from "./mock-data";
import { delayMessage, itemsRemovedMessage, sendDelayUpdate, sendItemsRemoved, type DelayReason } from "./customer-update";
import { formatMoney, formatTime } from "./format";
import { newId } from "./ids";
import { notify } from "./notify";
import { canAct, staleActionMessage, type OrderAction } from "./order-flow";
import { describeRemoved, removeLines, type LineRemoval } from "./remove-items";
import { readSavedSetup } from "./saved";
import { toast } from "./toast";
import type {
  DayHours,
  Item,
  Member,
  Order,
  OrderEvent,
  PortalState,
  Profile,
  Role,
  Vendor,
  VendorStatus,
} from "./types";

let state: PortalState | null = null;
const listeners = new Set<() => void>();

const GUIDE_KEY = "bereka-guide-dismissed";
const SAVED_KEY = "bereka-portal-v1";

// Until the backend is connected, the restaurant's own setup (menu, profile,
// opening hours) is kept in this browser so it survives a page reload.
// Orders and history are sample data and are made up fresh on each load.
type Saved = Pick<
  PortalState,
  "sections" | "items" | "modifierGroups" | "unpublished" | "profile" | "schedule"
> & { name: string };

function save(s: PortalState) {
  const saved: Saved = {
    sections: s.sections,
    items: s.items,
    modifierGroups: s.modifierGroups,
    unpublished: s.unpublished,
    profile: s.profile,
    schedule: s.schedule,
    name: s.vendor.name,
  };
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    saveFailed = false;
  } catch {
    // Storage full or blocked. Changes still last until reload, but say so once
    // instead of letting the restaurant find out when their edits are gone.
    if (!saveFailed) {
      saveFailed = true;
      toast(
        "This browser could not save your changes, so they will be lost if the page reloads. Try smaller logo or header images, or leave private browsing.",
      );
    }
  }
}

let saveFailed = false;

/** Remakes the sample orders, history and reviews from the restaurant's current menu. */
function withSampleActivity(s: PortalState): PortalState {
  return { ...s, ...sampleActivity(Date.now(), s) };
}

function getState(): PortalState {
  if (!state) {
    state = seed(Date.now());
    try {
      if (localStorage.getItem(GUIDE_KEY)) state = { ...state, showGuide: false };
      // Only the parts that pass the checks are used; the rest keep their defaults.
      const { name, ...rest } = readSavedSetup(localStorage.getItem(SAVED_KEY));
      if (Object.keys(rest).length > 0 || name) {
        state = withSampleActivity({
          ...state,
          ...rest,
          vendor: { ...state.vendor, name: name ?? state.vendor.name },
        });
      }
    } catch {
      // Storage can be blocked; start from the defaults.
    }
  }
  return state;
}

/** Clears this browser's saved menu and profile and starts again from an empty menu. */
export function resetSavedSetup() {
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {
    // Nothing saved.
  }
  const fresh = seed(Date.now());
  update((s) => ({
    ...s,
    sections: fresh.sections,
    items: fresh.items,
    modifierGroups: fresh.modifierGroups,
    unpublished: [],
    profile: fresh.profile,
    schedule: fresh.schedule,
    vendor: { ...s.vendor, name: fresh.vendor.name },
    orders: fresh.orders,
    reviews: fresh.reviews,
    nextOrderNumber: fresh.nextOrderNumber,
  }));
  toast("Menu and profile cleared on this device.");
}

export function dismissGuide() {
  try {
    localStorage.setItem(GUIDE_KEY, "1");
  } catch {
    // Still hide it for this visit.
  }
  update((s) => ({ ...s, showGuide: false }));
}

function update(fn: (s: PortalState) => PortalState) {
  const before = getState();
  state = fn(before);
  if (
    state.sections !== before.sections ||
    state.items !== before.items ||
    state.modifierGroups !== before.modifierGroups ||
    state.unpublished !== before.unpublished ||
    state.profile !== before.profile ||
    state.schedule !== before.schedule ||
    state.vendor.name !== before.vendor.name
  ) {
    save(state);
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Null on the server and during hydration; the shell shows a skeleton then. */
export function usePortal(): PortalState | null {
  return useSyncExternalStore(subscribe, getState, () => null);
}

// --- clock -----------------------------------------------------------------

let nowValue = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const clockListeners = new Set<() => void>();

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (!timer) {
    timer = setInterval(() => {
      nowValue = Date.now();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function getNow() {
  if (!nowValue) nowValue = Date.now();
  return nowValue;
}

/** Current time, refreshed every second. 0 on the server. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, getNow, () => 0);
}

// --- derived ---------------------------------------------------------------

export function isItemAvailable(item: Item, now: number): boolean {
  if (item.available) return true;
  return item.unavailableUntil !== null && now >= item.unavailableUntil;
}

export function vendorStatus(vendor: Vendor, now: number): VendorStatus {
  if (vendor.status === "paused" && vendor.pausedUntil !== null && now >= vendor.pausedUntil) {
    return "open";
  }
  return vendor.status;
}

// --- orders ----------------------------------------------------------------

function patchOrder(id: string, fn: (o: Order) => Order) {
  update((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? fn(o) : o)) }));
}

function orderNumber(id: string): string {
  return getState().orders.find((o) => o.id === id)?.number ?? "";
}

function findOrder(id: string): Order | undefined {
  return getState().orders.find((o) => o.id === id);
}

function promisedTime(o: Order): string {
  return formatTime((o.acceptedAt ?? o.placedAt) + o.prepMinutes * 60_000);
}

/** Device notification for a status change. One per order, so the newest replaces the last. */
function notifyStatus(id: string, title: (o: Order) => string, body: (o: Order) => string) {
  const order = findOrder(id);
  if (order) notify("statusChanges", title(order), body(order), `order-${id}`);
}

function withEvent(o: Order, event: OrderEvent, patch: Partial<Order>): Order {
  return { ...o, ...patch, events: [...o.events, event] };
}

/**
 * The order, if `action` fits its current status. Otherwise tells staff why
 * nothing happened (usually another screen already moved the order on).
 */
function orderFor(id: string, action: OrderAction): Order | undefined {
  const order = findOrder(id);
  if (!order) {
    toast("That order is no longer on this screen. Nothing was changed.");
    return undefined;
  }
  if (!canAct(order.status, action)) {
    toast(staleActionMessage(order.number, order.status));
    return undefined;
  }
  return order;
}

export function acceptOrder(id: string, prepMinutes: number) {
  if (!orderFor(id, "accept")) return;
  if (!Number.isFinite(prepMinutes) || prepMinutes <= 0) return;
  const at = Date.now();
  patchOrder(id, (o) => withEvent(o, { type: "accepted", at }, { status: "preparing", acceptedAt: at, prepMinutes }));
  toast(`Order #${orderNumber(id)} accepted. Ready in ${prepMinutes} min.`);
  notifyStatus(
    id,
    (o) => `Order #${o.number} accepted`,
    (o) => `Now preparing. Promised for ${promisedTime(o)}.`,
  );
}

/** Kitchen needs longer: push the promised time back and tell the customer. */
export function extendOrder(id: string, minutes: number, reason: DelayReason = "none") {
  const before = orderFor(id, "extend");
  if (!before) return;
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const newTime = formatTime((before.acceptedAt ?? before.placedAt) + (before.prepMinutes + minutes) * 60_000);
  const message = delayMessage({
    restaurant: getState().vendor.name,
    orderNumber: before.number,
    minutes,
    newTime,
    reason,
  });
  const at = Date.now();
  patchOrder(id, (o) =>
    withEvent(
      o,
      { type: "extended", at, note: `${minutes} more minutes`, customerMessage: message.body },
      { prepMinutes: o.prepMinutes + minutes, addedMinutes: (o.addedMinutes ?? 0) + minutes },
    ),
  );
  void sendDelayUpdate(id, minutes, reason, message).then(({ delivered }) =>
    toast(
      delivered
        ? `${minutes} minutes added to order #${before.number}. Customer told: ready around ${newTime}.`
        : `${minutes} minutes added to order #${before.number}, but the customer could not be reached.`,
    ),
  );
  notifyStatus(
    id,
    (o) => `Order #${o.number}: ${minutes} minutes added`,
    () => `New promised time ${newTime}. The customer has been told.`,
  );
}

/**
 * The kitchen has run out of some dishes: take them off the order, refund the
 * customer and tell them. With `markSoldOut`, the dishes also go off sale so
 * no new order asks for them. Returns false if nothing was changed.
 */
export function removeOrderItems(id: string, removals: LineRemoval[], markSoldOut: boolean): boolean {
  const before = orderFor(id, "removeItems");
  if (!before) return false;
  const result = removeLines(before.lines, removals);
  if (!result.ok) {
    toast(result.error);
    return false;
  }
  const { lines, removed, refund } = result;
  const message = itemsRemovedMessage({
    restaurant: getState().vendor.name,
    orderNumber: before.number,
    removed,
    refund: formatMoney(refund),
  });
  const at = Date.now();
  const soldOutIds = new Set(markSoldOut ? removed.map((r) => r.itemId) : []);
  update((s) => ({
    ...s,
    orders: s.orders.map((o) =>
      o.id === id
        ? withEvent(
            o,
            { type: "items_removed", at, note: `${describeRemoved(removed)} (${formatMoney(refund)} refunded)`, customerMessage: message.body },
            { lines, total: o.total - refund, refunded: (o.refunded ?? 0) + refund },
          )
        : o,
    ),
    items: soldOutIds.size
      ? s.items.map((i) => (soldOutIds.has(i.id) ? { ...i, available: false, unavailableUntil: null } : i))
      : s.items,
  }));
  const count = removed.reduce((sum, r) => sum + r.qty, 0);
  const countLabel = `${count} item${count === 1 ? "" : "s"}`;
  const what = `${countLabel} removed from order #${before.number}`;
  const soldOut = soldOutIds.size ? " Marked as sold out on the menu." : "";
  void sendItemsRemoved(id, removals, refund, message).then(({ delivered }) =>
    toast(
      delivered
        ? `${what}. Customer told and refunded ${formatMoney(refund)}.${soldOut}`
        : `${what}, but the customer could not be reached.${soldOut}`,
    ),
  );
  notifyStatus(
    id,
    (o) => `Order #${o.number}: ${countLabel} removed`,
    () => `${describeRemoved(removed)}. The customer has been told.`,
  );
  return true;
}

/** The reason is optional; an empty one is stored as no reason. */
export function declineOrder(id: string, reason?: string) {
  if (!orderFor(id, "decline")) return;
  const at = Date.now();
  const given = reason?.trim() || undefined;
  patchOrder(id, (o) =>
    withEvent(o, { type: "declined", at, note: given }, { status: "declined", closedAt: at, reason: given }),
  );
  toast(`Order #${orderNumber(id)} declined.`);
  notifyStatus(
    id,
    (o) => `Order #${o.number} declined`,
    () => (given ? `Reason: ${given}.` : "No reason given."),
  );
}

export function markReady(id: string) {
  if (!orderFor(id, "ready")) return;
  const at = Date.now();
  patchOrder(id, (o) => withEvent(o, { type: "ready", at }, { status: "ready", readyAt: at }));
  toast(`Order #${orderNumber(id)} is ready for the courier.`);
  notifyStatus(
    id,
    (o) => `Order #${o.number} is ready`,
    () => "Waiting for the courier.",
  );
}

/** How staff confirmed the courier: by the courier's code, or by overriding without it. */
export type HandOverCheck = "code" | "override";

export function handOver(id: string, check: HandOverCheck) {
  if (!orderFor(id, "handOver")) return;
  const at = Date.now();
  const note = check === "code" ? "Courier code checked" : "Handed over without the courier code";
  patchOrder(id, (o) => withEvent(o, { type: "handed_over", at, note }, { status: "completed", closedAt: at }));
  toast(`Order #${orderNumber(id)} completed. You can find it in History.`);
  notifyStatus(
    id,
    (o) => `Order #${o.number} completed`,
    () => "Given to the courier.",
  );
}

/** Demo only: stands in for an order arriving from the customer app. */
export function simulateOrder() {
  const order = makeIncomingOrder(getState(), Date.now());
  update((s) => ({
    ...s,
    orders: [...s.orders, order],
    nextOrderNumber: s.nextOrderNumber + 3,
  }));
  const count = order.lines.reduce((sum, line) => sum + line.qty, 0);
  notify(
    "newOrders",
    `New order #${order.number}`,
    `${count} item${count === 1 ? "" : "s"} · ${formatMoney(order.total)}. Open the portal to accept.`,
    `order-${order.id}`,
  );
}

export function toggleMuted() {
  update((s) => ({ ...s, muted: !s.muted }));
}

// --- availability and timing (live, no publish needed) ----------------------

export function setItemAvailability(id: string, available: boolean, forMinutes?: number) {
  update((s) => ({
    ...s,
    items: s.items.map((i) =>
      i.id === id
        ? {
            ...i,
            available,
            unavailableUntil: !available && forMinutes ? Date.now() + forMinutes * 60_000 : null,
          }
        : i,
    ),
  }));
  const name = getState().items.find((i) => i.id === id)?.name ?? "Item";
  toast(
    available
      ? `${name} is back on sale.`
      : forMinutes
        ? `${name} is sold out for ${forMinutes} minutes.`
        : `${name} marked as sold out.`,
  );
}

export function setOptionAvailability(groupId: string, optionId: string, available: boolean) {
  update((s) => ({
    ...s,
    modifierGroups: s.modifierGroups.map((g) =>
      g.id === groupId
        ? { ...g, options: g.options.map((o) => (o.id === optionId ? { ...o, available } : o)) }
        : g,
    ),
  }));
}

export function setSectionPrep(id: string, minutes: number) {
  const clamped = Math.min(120, Math.max(5, minutes));
  update((s) => ({
    ...s,
    sections: s.sections.map((sec) => (sec.id === id ? { ...sec, prepMinutes: clamped } : sec)),
  }));
}

export function setBusyExtra(minutes: number) {
  update((s) => ({ ...s, busyExtra: minutes }));
  toast(minutes ? `Busy mode on: new orders get ${minutes} extra minutes.` : "Busy mode off.");
}

export function setVendorStatus(status: VendorStatus, pauseMinutes?: number) {
  update((s) => ({
    ...s,
    vendor: {
      ...s.vendor,
      status,
      pausedUntil: status === "paused" && pauseMinutes ? Date.now() + pauseMinutes * 60_000 : null,
    },
  }));
  toast(
    status === "open"
      ? "You are receiving orders."
      : status === "paused"
        ? `Orders paused for ${pauseMinutes} minutes.`
        : "You are closed. No new orders will come in.",
  );
}

// --- menu (staged until published) ------------------------------------------

function staged(s: PortalState, change: string): string[] {
  return [...s.unpublished, change];
}

export function saveItem(item: Item) {
  update((s) => {
    const exists = s.items.some((i) => i.id === item.id);
    return {
      ...s,
      items: exists ? s.items.map((i) => (i.id === item.id ? item : i)) : [...s.items, item],
      unpublished: staged(s, `${exists ? "Edited" : "Added"} ${item.name}`),
    };
  });
  toast(`${item.name} saved. Press Publish to show customers.`);
}

export function deleteItem(id: string) {
  update((s) => {
    const item = s.items.find((i) => i.id === id);
    if (!item) return s;
    return {
      ...s,
      items: s.items.filter((i) => i.id !== id),
      unpublished: staged(s, `Removed ${item.name}`),
    };
  });
}

/** Adds items read from a menu photo. Staged like any other menu edit. */
export interface ImportItem {
  name: string;
  description: string;
  /** cents */
  price: number;
  image?: string;
  sku?: string;
  addOnKeys?: string[];
}

export interface ImportAddOnGroup {
  key: string;
  name: string;
  required: boolean;
  multiSelect: boolean;
  options: { name: string; /** cents */ price: number; isDefault: boolean }[];
}

/** Adds checked items from a menu photo or catalog file. Staged until Publish. */
export function importMenu(
  sections: { name: string; items: ImportItem[] }[],
  addOns: ImportAddOnGroup[] = [],
  source: "photo" | "file" = "photo",
) {
  let added = 0;
  update((s) => {
    const nextSections = [...s.sections];
    const nextItems = [...s.items];
    const nextGroups = [...s.modifierGroups];

    // Only create the add-on groups that a checked item actually uses; reuse one with the same name.
    const used = new Set(sections.flatMap((sec) => sec.items.flatMap((i) => i.addOnKeys ?? [])));
    const groupIdByKey = new Map<string, string>();
    addOns
      .filter((g) => used.has(g.key))
      .forEach((g) => {
        const existing = nextGroups.find((x) => x.name.trim().toLowerCase() === g.name.trim().toLowerCase());
        if (existing) {
          groupIdByKey.set(g.key, existing.id);
          return;
        }
        const id = newId("mg");
        nextGroups.push({
          id,
          name: g.name,
          required: g.required,
          multiSelect: g.multiSelect,
          options: g.options.map((o, oi) => ({
            id: `${id}-o${oi}`,
            name: o.name,
            price: o.price,
            available: true,
            isDefault: o.isDefault,
          })),
        });
        groupIdByKey.set(g.key, id);
      });

    sections.forEach((incoming) => {
      if (incoming.items.length === 0) return;
      // Reuse a section with the same name so a second import does not duplicate it.
      let section = nextSections.find((sec) => sec.name.trim().toLowerCase() === incoming.name.trim().toLowerCase());
      if (!section) {
        section = { id: newId("sec"), name: incoming.name.trim(), prepMinutes: 15 };
        nextSections.push(section);
      }
      incoming.items.forEach((item) => {
        nextItems.push({
          id: newId("it"),
          sectionId: section.id,
          name: item.name,
          description: item.description,
          price: item.price,
          available: true,
          unavailableUntil: null,
          popular: false,
          modifierGroupIds: (item.addOnKeys ?? []).flatMap((k) => groupIdByKey.get(k) ?? []),
          image: item.image ?? null,
          sku: item.sku,
        });
        added += 1;
      });
    });
    // Sample orders and history switch to the restaurant's own dishes.
    return withSampleActivity({
      ...s,
      sections: nextSections,
      items: nextItems,
      modifierGroups: nextGroups,
      unpublished: staged(
        s,
        `Added ${added} item${added === 1 ? "" : "s"} from ${source === "file" ? "a menu file" : "a menu photo"}`,
      ),
    });
  });
  toast(`${added} item${added === 1 ? "" : "s"} added to your menu. Press Publish to show customers.`);
}

export function addSection(name: string) {
  update((s) => ({
    ...s,
    sections: [...s.sections, { id: newId("sec"), name, prepMinutes: 15 }],
    unpublished: staged(s, `Added section ${name}`),
  }));
}

export function moveSection(id: string, direction: -1 | 1) {
  update((s) => {
    const index = s.sections.findIndex((sec) => sec.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= s.sections.length) return s;
    const sections = [...s.sections];
    [sections[index], sections[target]] = [sections[target], sections[index]];
    return { ...s, sections, unpublished: staged(s, `Moved section ${s.sections[index].name}`) };
  });
}

export function setScheduleDay(index: number, hours: DayHours) {
  update((s) => ({
    ...s,
    schedule: s.schedule.map((d, i) => (i === index ? hours : d)),
    unpublished: staged(s, "Changed opening hours"),
  }));
}

export function publishMenu() {
  update((s) => ({ ...s, unpublished: [] }));
  toast("Menu published. Customers now see your changes.");
}

// --- restaurant profile ------------------------------------------------------

export function saveProfile(patch: Partial<Profile>, name?: string) {
  update((s) => ({
    ...s,
    profile: { ...s.profile, ...patch },
    vendor: name ? { ...s.vendor, name } : s.vendor,
  }));
  toast("Restaurant profile saved.");
}

// --- team --------------------------------------------------------------------

export function inviteMember(input: { name: string; email: string; position: string; role: Role }) {
  update((s) => ({
    ...s,
    team: [...s.team, { ...input, id: newId("m"), blocked: false, joinedAt: Date.now() }],
  }));
  toast(`Invite sent to ${input.email}.`);
}

export function patchMember(id: string, patch: Partial<Member>) {
  update((s) => ({ ...s, team: s.team.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
}

// --- offers ------------------------------------------------------------------

export function joinOffer(id: string, percent: number, itemIds: string[]) {
  update((s) => ({
    ...s,
    offers: s.offers.map((o) => (o.id === id ? { ...o, joined: true, percent, itemIds } : o)),
  }));
  toast("Offer saved.");
}

export function leaveOffer(id: string) {
  update((s) => ({
    ...s,
    offers: s.offers.map((o) => (o.id === id ? { ...o, joined: false, itemIds: [] } : o)),
  }));
}
