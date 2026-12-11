import assert from "node:assert/strict";
import { test } from "node:test";
import { canAct, isClosed, staleActionMessage, type OrderAction } from "./order-flow.ts";
import type { OrderStatus } from "./types.ts";

const STATUSES: OrderStatus[] = ["new", "preparing", "ready", "completed", "declined", "canceled"];
const ACTIONS: OrderAction[] = ["accept", "decline", "extend", "removeItems", "ready", "handOver"];

// Every allowed step, written out. Anything not listed must be refused.
const ALLOWED = new Set([
  "new:accept",
  "new:decline",
  "preparing:extend",
  "new:removeItems",
  "preparing:removeItems",
  "preparing:ready",
  "ready:handOver",
]);

test("only the listed steps are allowed, for every status and action", () => {
  for (const status of STATUSES) {
    for (const action of ACTIONS) {
      assert.equal(canAct(status, action), ALLOWED.has(`${status}:${action}`), `${status} → ${action}`);
    }
  }
});

test("closed orders accept no action at all", () => {
  for (const status of STATUSES.filter(isClosed)) {
    for (const action of ACTIONS) assert.equal(canAct(status, action), false, `${status} → ${action}`);
  }
});

test("an order cannot be handed over before it is ready", () => {
  assert.equal(canAct("new", "handOver"), false);
  assert.equal(canAct("preparing", "handOver"), false);
});

test("a second accept from another screen is refused with a clear message", () => {
  assert.equal(canAct("preparing", "accept"), false);
  assert.equal(staleActionMessage("142", "preparing"), "Order #142 is already being prepared. Nothing was changed.");
});
