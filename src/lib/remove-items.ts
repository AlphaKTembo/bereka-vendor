// Taking dishes the kitchen has run out of off an order that is already in.
//
// Lines are picked by their position in the order, not by item id, because the
// same dish can appear twice with different add-ons. At least one dish must stay:
// if nothing on the order can be made, the order is declined instead.

import type { OrderLine } from "./types";

export interface LineRemoval {
  /** Position of the line in `order.lines`. */
  index: number;
  /** How many of that line to take off, from 1 up to the line's quantity. */
  qty: number;
}

export interface RemovedLine {
  itemId: string;
  name: string;
  qty: number;
  /** cents */
  refund: number;
}

export type RemovalResult =
  | { ok: true; lines: OrderLine[]; removed: RemovedLine[]; refund: number }
  | { ok: false; error: string };

export function removeLines(lines: OrderLine[], removals: LineRemoval[]): RemovalResult {
  const byIndex = new Map<number, number>();
  for (const r of removals) {
    if (!Number.isInteger(r.index) || r.index < 0 || r.index >= lines.length) {
      return { ok: false, error: "That dish is no longer on the order." };
    }
    if (!Number.isInteger(r.qty) || r.qty < 0) return { ok: false, error: "Choose how many to remove." };
    if (r.qty === 0) continue;
    const total = (byIndex.get(r.index) ?? 0) + r.qty;
    if (total > lines[r.index].qty) {
      return { ok: false, error: `Only ${lines[r.index].qty} × ${lines[r.index].name} were ordered.` };
    }
    byIndex.set(r.index, total);
  }
  if (byIndex.size === 0) return { ok: false, error: "Choose at least one dish to remove." };

  const removed: RemovedLine[] = [];
  const kept: OrderLine[] = [];
  lines.forEach((line, index) => {
    const qty = byIndex.get(index) ?? 0;
    if (qty > 0) removed.push({ itemId: line.itemId, name: line.name, qty, refund: line.unitPrice * qty });
    if (line.qty - qty > 0) kept.push({ ...line, qty: line.qty - qty });
  });

  if (kept.length === 0) {
    return { ok: false, error: "Every dish would be removed. Decline the order instead." };
  }
  return { ok: true, lines: kept, removed, refund: removed.reduce((sum, r) => sum + r.refund, 0) };
}

/** "2 × Falafel wrap, 1 × Fries" */
export function describeRemoved(removed: { name: string; qty: number }[]): string {
  return removed.map((r) => `${r.qty} × ${r.name}`).join(", ");
}
