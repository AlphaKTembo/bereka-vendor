import assert from "node:assert/strict";
import { test } from "node:test";
import { newId } from "./ids.ts";

test("ids made in the same instant never repeat", () => {
  const ids = Array.from({ length: 10_000 }, () => newId("sec"));
  assert.equal(new Set(ids).size, ids.length);
  assert.match(ids[0], /^sec-[0-9a-f]{24}$/);
});
