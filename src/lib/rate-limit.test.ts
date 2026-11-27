import assert from "node:assert/strict";
import { test } from "node:test";
import { createLimiter } from "./rate-limit.ts";

test("allows up to the limit in one window, then refuses", () => {
  const limiter = createLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => limiter.take("a", 0)), [true, true, true, false]);
});

test("a new window starts fresh", () => {
  const limiter = createLimiter(1, 1000);
  assert.equal(limiter.take("a", 0), true);
  assert.equal(limiter.take("a", 999), false);
  assert.equal(limiter.take("a", 1000), true);
});

test("each client has its own count", () => {
  const limiter = createLimiter(1, 1000);
  assert.equal(limiter.take("a", 0), true);
  assert.equal(limiter.take("b", 0), true);
  assert.equal(limiter.take("a", 1), false);
});
