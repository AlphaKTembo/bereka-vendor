import assert from "node:assert/strict";
import { test } from "node:test";
import { itemsRemovedMessage } from "./customer-update.ts";
import { describeRemoved, removeLines } from "./remove-items.ts";
import type { OrderLine } from "./types.ts";

const LINES: OrderLine[] = [
  { itemId: "wrap", name: "Falafel wrap", qty: 2, unitPrice: 850, modifiers: [] },
  { itemId: "fries", name: "Fries", qty: 1, unitPrice: 300, modifiers: ["Large"] },
  { itemId: "wrap", name: "Falafel wrap", qty: 1, unitPrice: 950, modifiers: ["Extra halloumi"] },
];

test("removing part of a line keeps the rest and refunds only what was taken off", () => {
  const result = removeLines(LINES, [{ index: 0, qty: 1 }]);
  assert.ok(result.ok);
  assert.equal(result.lines[0].qty, 1);
  assert.equal(result.lines.length, 3);
  assert.equal(result.refund, 850);
});

test("removing a whole line drops it, and lines are picked by position, not item id", () => {
  const result = removeLines(LINES, [{ index: 2, qty: 1 }, { index: 1, qty: 1 }]);
  assert.ok(result.ok);
  assert.deepEqual(result.lines.map((l) => l.name), ["Falafel wrap"]);
  assert.equal(result.lines[0].modifiers.length, 0);
  assert.equal(result.refund, 1250);
  assert.equal(describeRemoved(result.removed), "1 × Fries, 1 × Falafel wrap");
});

test("the order is never emptied: removing everything is refused", () => {
  const result = removeLines(LINES, [{ index: 0, qty: 2 }, { index: 1, qty: 1 }, { index: 2, qty: 1 }]);
  assert.equal(result.ok, false);
});

test("bad requests change nothing", () => {
  assert.equal(removeLines(LINES, []).ok, false);
  assert.equal(removeLines(LINES, [{ index: 0, qty: 0 }]).ok, false);
  assert.equal(removeLines(LINES, [{ index: 0, qty: 3 }]).ok, false);
  assert.equal(removeLines(LINES, [{ index: 0, qty: 1 }, { index: 0, qty: 2 }]).ok, false);
  assert.equal(removeLines(LINES, [{ index: 9, qty: 1 }]).ok, false);
  assert.equal(removeLines(LINES, [{ index: 0, qty: -1 }]).ok, false);
  assert.equal(removeLines(LINES, [{ index: 0, qty: 1.5 }]).ok, false);
});

test("the customer is told what was removed and how much comes back", () => {
  const message = itemsRemovedMessage({
    restaurant: "Mama's Kitchen",
    orderNumber: "142",
    removed: [{ name: "Fries", qty: 1 }],
    refund: "$3.00",
  });
  assert.equal(message.title, "An item removed from order #142");
  assert.equal(
    message.body,
    "Sorry, Mama's Kitchen has run out of 1 × Fries. You will be refunded $3.00. The rest of your order is still coming.",
  );
  assert.match(
    itemsRemovedMessage({ restaurant: "X", orderNumber: "1", removed: [{ name: "A", qty: 2 }], refund: "$1" }).title,
    /^2 items removed/,
  );
});
