const TYPE_CHART = {
  fire: { grass: 2, ice: 2, bug: 2, steel: 2, fire: .5, water: .5, rock: .5, dragon: .5 },
  water: { fire: 2, ground: 2, rock: 2, water: .5, grass: .5, dragon: .5 },
  electric: { water: 2, flying: 2, electric: .5, grass: .5, dragon: .5, ground: 0 },
  grass: { water: 2, ground: 2, rock: 2, fire: .5, grass: .5, poison: .5, flying: .5, bug: .5, dragon: .5, steel: .5 },
  ice: { grass: 2, ground: 2, flying: 2, dragon: 2, water: .5, ice: .5, steel: .5, fire: .5 },
  fighting: { normal: 2, ice: 2, rock: 2, dark: 2, steel: 2, ghost: 0, poison: .5, flying: .5, psychic: .5, bug: .5, fairy: .5 },
  ground: { electric: 2, fire: 2, poison: 2, rock: 2, steel: 2, grass: .5, bug: .5, flying: 0 },
  flying: { grass: 2, fighting: 2, bug: 2, electric: .5, rock: .5, steel: .5 },
  psychic: { fighting: 2, poison: 2, psychic: .5, steel: .5, dark: 0 },
  bug: { grass: 2, psychic: 2, dark: 2, fire: .5, fighting: .5, flying: .5, ghost: .5, steel: .5, fairy: .5 },
  rock: { fire: 2, ice: 2, flying: 2, bug: 2, fighting: .5, ground: .5, steel: .5 },
  ghost: { psychic: 2, ghost: 2, dark: .5, normal: 0 },
  dragon: { dragon: 2, steel: .5, fairy: 0 },
  dark: { psychic: 2, ghost: 2, fighting: .5, dark: .5, fairy: .5 },
  steel: { ice: 2, rock: 2, fairy: 2, fire: .5, water: .5, electric: .5, steel: .5 },
  fairy: { fighting: 2, dragon: 2, dark: 2, fire: .5, poison: .5, steel: .5 },
};

export function isSupportedRaidAction(action) {
  return action && (action.type === "move" || action.type === "switch");
}

export function raidEffectiveness(moveType, defenderTypes = []) {
  return defenderTypes.reduce((scale, type) => scale * (TYPE_CHART[moveType]?.[type] ?? 1), 1);
}

export function calculateRaidDamage(attacker, defenderTypes, defenderDefense, power, moveType, random = Math.random) {
  const type = raidEffectiveness(moveType, defenderTypes);
  if (!type) return 0;
  const stab = attacker.types.includes(moveType) ? 1.5 : 1;
  const base = Math.floor((((2 * attacker.level / 5 + 2) * power * Math.max(1, attacker.attack)) / Math.max(1, defenderDefense)) / 50) + 2;
  return Math.max(1, Math.floor(base * stab * type * (.9 + random() * .1)));
}

export function nextRaidTurn(members, from) {
  for (let step = 1; step <= members.length; step += 1) {
    const index = (from + step) % members.length;
    const member = members[index];
    if (member && !member.eliminated && member.party.some((pokemon) => pokemon.hp > 0)) return index;
  }
  return null;
}
