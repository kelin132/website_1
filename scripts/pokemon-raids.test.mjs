import test from "node:test";
import assert from "node:assert/strict";
import { calculateRaidDamage, isSupportedRaidAction, nextRaidTurn, raidEffectiveness } from "../src/lib/raid-combat.mjs";

test("raid action allowlist excludes all healing items", () => {
  assert.equal(isSupportedRaidAction({ type: "move" }), true);
  assert.equal(isSupportedRaidAction({ type: "switch" }), true);
  for (const type of ["item", "heal", "potion", "revive", "forfeit"]) {
    assert.equal(isSupportedRaidAction({ type }), false, `${type} must not be a raid action`);
  }
});

test("raid turns rotate through living trainers and skip eliminated parties", () => {
  const members = [
    { eliminated: false, party: [{ hp: 12 }] },
    { eliminated: true, party: [{ hp: 0 }] },
    { eliminated: false, party: [{ hp: 42 }] },
    { eliminated: false, party: [{ hp: 0 }, { hp: 8 }] },
  ];
  assert.equal(nextRaidTurn(members, 0), 2);
  assert.equal(nextRaidTurn(members, 2), 3);
  members[3].party[1].hp = 0;
  members[3].eliminated = true;
  assert.equal(nextRaidTurn(members, 2), 0);
  assert.equal(nextRaidTurn(members.map((member) => ({ ...member, eliminated: true })), 2), null);
});

test("raid move damage applies STAB and type matchups, including immunities", () => {
  const attacker = { level: 70, attack: 180, types: ["fire"] };
  const neutral = calculateRaidDamage(attacker, ["normal"], 120, 80, "fire", () => 0.5);
  const resistant = calculateRaidDamage(attacker, ["water"], 120, 80, "fire", () => 0.5);
  const superEffective = calculateRaidDamage(attacker, ["steel"], 120, 80, "fire", () => 0.5);
  assert.equal(raidEffectiveness("electric", ["ground"]), 0);
  assert.equal(calculateRaidDamage(attacker, ["ground"], 120, 80, "electric", () => 0.5), 0);
  assert.ok(superEffective > neutral && neutral > resistant);
});
