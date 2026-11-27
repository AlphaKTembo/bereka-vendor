import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv, readCatalogFile } from "./catalog-file.ts";

test("CSV: quotes, doubled quotes, commas and line breaks inside quotes", () => {
  const text = 'a,b,c\r\n"1,5","say ""hi""","two\nlines"\n';
  assert.deepEqual(parseCsv(text), [
    ["a", "b", "c"],
    ["1,5", 'say "hi"', "two\nlines"],
  ]);
});

test("CSV: byte-order mark and blank lines are ignored", () => {
  assert.deepEqual(parseCsv("﻿a,b\n\n1,2\n,\n"), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("spreadsheet files are told apart from CSV", () => {
  assert.deepEqual(readCatalogFile("menu.xlsx", ""), { ok: false, error: "excel" });
  assert.deepEqual(readCatalogFile("menu.numbers", ""), { ok: false, error: "numbers" });
});

test("missing required columns are named", () => {
  assert.deepEqual(readCatalogFile("m.csv", "id,name\n1,Burger"), {
    ok: false,
    error: "columns",
    missing: ["section", "price"],
  });
});

test("a file with only the required columns is read (no description column)", () => {
  const out = readCatalogFile("m.csv", "id,section,name,price\n1,Burgers,Classic,8.50");
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.deepEqual(out.result.sections[0].items[0], {
    name: "Classic",
    description: "",
    price: 8.5,
    unsure: false,
    image: undefined,
    sku: "1",
    hidden: false,
    addOnKeys: [],
  });
});

test("one product over several rows: languages and add-on choices fold into one item", () => {
  const csv = [
    "id,sku,visible,section,locale,name,description,price,optionId,optionName,optionRequired,optionIsMultiSelect,optionValueId,optionValue,optionValuePrice,optionValueDefault",
    "7.0,B7,1,Burgers,fr,Burger classique,,8,30,Taille,1,0,301,Normal,0,1",
    "7,B7,1,Burgers,en,Classic Burger,Beef  patty,8,30,Size,1,0,301,Regular,0,1",
    "7,B7,1,Burgers,en,Classic Burger,Beef  patty,8,30,Size,1,0,302,Large,2.5,0",
    "9,,0,Drinks,fr,Thé glacé,,3,,,,,,,,",
  ].join("\n");
  const out = readCatalogFile("m.csv", csv);
  assert.equal(out.ok, true);
  if (!out.ok) return;

  assert.deepEqual(out.summary, { products: 2, sections: 2, addOnGroups: 1, hidden: 1, otherLanguage: 1 });
  const burger = out.result.sections[0].items[0];
  assert.equal(burger.name, "Classic Burger", "the English row wins");
  assert.equal(burger.description, "Beef patty", "extra spaces collapse");
  assert.equal(burger.sku, "B7");
  assert.deepEqual(burger.addOnKeys, ["file-30"]);
  assert.deepEqual(out.result.addOns, [
    {
      key: "file-30",
      name: "Size",
      required: true,
      multiSelect: false,
      options: [
        { key: "301", name: "Regular", price: 0, isDefault: true },
        { key: "302", name: "Large", price: 2.5, isDefault: false },
      ],
    },
  ]);
  const tea = out.result.sections[1].items[0];
  assert.equal(tea.hidden, true);
  assert.equal(tea.sku, "9", "the product id stands in for a missing SKU");
});
