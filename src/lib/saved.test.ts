import assert from "node:assert/strict";
import { test } from "node:test";
import { readSavedSetup } from "./saved.ts";

const section = { id: "sec-1", name: "Burgers", prepMinutes: 15 };
const item = {
  id: "it-1",
  sectionId: "sec-1",
  name: "Classic Burger",
  description: "",
  price: 800,
  available: true,
  unavailableUntil: null,
  popular: false,
  modifierGroupIds: [],
};
const day = { closed: false, open: "09:00", close: "22:00" };

test("nothing saved, unreadable text or the wrong type gives no parts", () => {
  assert.deepEqual(readSavedSetup(null), {});
  assert.deepEqual(readSavedSetup("{not json"), {});
  assert.deepEqual(readSavedSetup("42"), {});
  assert.deepEqual(readSavedSetup("null"), {});
});

test("valid parts come back as saved", () => {
  const out = readSavedSetup(JSON.stringify({ sections: [section], items: [item], name: "Mama's Kitchen" }));
  assert.deepEqual(out.sections, [section]);
  assert.deepEqual(out.items, [item]);
  assert.equal(out.name, "Mama's Kitchen");
});

test("one damaged part is dropped without losing the menu", () => {
  const out = readSavedSetup(
    JSON.stringify({ sections: [section], items: [item], schedule: [day, day], profile: { logo: 5 } }),
  );
  assert.deepEqual(out.items, [item]);
  assert.equal(out.schedule, undefined, "a week needs 7 days");
  assert.equal(out.profile, undefined);
});

test("items whose section is gone are dropped", () => {
  const orphan = { ...item, id: "it-2", sectionId: "sec-gone" };
  const out = readSavedSetup(JSON.stringify({ sections: [section], items: [item, orphan] }));
  assert.deepEqual(out.items, [item]);
});

test("items are not used when their sections could not be read", () => {
  const out = readSavedSetup(JSON.stringify({ sections: "broken", items: [item] }));
  assert.equal(out.items, undefined);
});

test("an item with a negative or missing price is refused", () => {
  assert.equal(readSavedSetup(JSON.stringify({ sections: [section], items: [{ ...item, price: -1 }] })).items, undefined);
  const { price, ...noPrice } = item;
  void price;
  assert.equal(readSavedSetup(JSON.stringify({ sections: [section], items: [noPrice] })).items, undefined);
});
