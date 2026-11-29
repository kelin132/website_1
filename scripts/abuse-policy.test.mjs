import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAbuse, DAY, protectedSignal } from "../src/lib/abuseCore.mjs";
const now = Date.UTC(2026, 10, 29);
test("website behavior detection never treats network sharing as proof", () => {
  assert.deepEqual(evaluateAbuse([{ kind: "network", actorId: "a", peerId: "b", at: now }], now), []);
  const wins = Array.from({ length: 8 }, (_, i) => ({ _id: String(i), kind: "battle", actorId: "a", peerId: "b", at: now }));
  assert.equal(evaluateAbuse(wins, now)[0].rule, "one-sided-battles");
  assert.deepEqual(evaluateAbuse(wins.map(e => ({ ...e, at: now - 8 * DAY })), now), []);
});
test("website protected identifiers rotate daily", () => {
  const key = Buffer.from("fixture-key-not-a-real-credential");
  assert.notEqual(protectedSignal(key, "browser", "fixture-browser", now), protectedSignal(key, "browser", "fixture-browser", now + DAY));
});
