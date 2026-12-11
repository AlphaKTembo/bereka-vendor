// The steps an order can go through, in one place. The store refuses any
// action that does not fit the order's current status (for example handing
// over an order that was never marked ready, or accepting it twice when two
// screens are open). The backend must enforce the same rules.
//
//   new ──accept──▶ preparing ──ready──▶ ready ──hand over──▶ completed
//    │                 ▲  │
//    └──decline──▶ declined └─extend─┘
//
// Dishes the kitchen has run out of can be removed while the order is new or
// being prepared (the order keeps its status). Once it is packed, it is too late.

import type { OrderStatus } from "./types";

export type OrderAction = "accept" | "decline" | "extend" | "removeItems" | "ready" | "handOver";

const ALLOWED_FROM: Record<OrderAction, readonly OrderStatus[]> = {
  accept: ["new"],
  decline: ["new"],
  extend: ["preparing"],
  removeItems: ["new", "preparing"],
  ready: ["preparing"],
  handOver: ["ready"],
};

export function canAct(status: OrderStatus, action: OrderAction): boolean {
  return ALLOWED_FROM[action].includes(status);
}

/** Orders that need no more work from the kitchen. */
export function isClosed(status: OrderStatus): boolean {
  return status === "completed" || status === "declined" || status === "canceled";
}

/** Shown when an action no longer fits, usually because another screen got there first. */
export function staleActionMessage(orderNumber: string, status: OrderStatus): string {
  const where: Record<OrderStatus, string> = {
    new: "is still waiting to be accepted",
    preparing: "is already being prepared",
    ready: "is already ready for the courier",
    completed: "has already been handed over",
    declined: "has already been declined",
    canceled: "was canceled",
  };
  return `Order #${orderNumber} ${where[status]}. Nothing was changed.`;
}
