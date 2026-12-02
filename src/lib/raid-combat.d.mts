type RaidAttacker = {
  level: number;
  attack: number;
  types: string[];
};

type RaidPokemon = { hp: number };
type RaidMemberState = { eliminated: boolean; party: RaidPokemon[] };

export function isSupportedRaidAction(action: unknown): action is { type: "move" | "switch" };
export function raidEffectiveness(moveType: string, defenderTypes?: string[]): number;
export function calculateRaidDamage(
  attacker: RaidAttacker,
  defenderTypes: string[],
  defenderDefense: number,
  power: number,
  moveType: string,
  random?: () => number,
): number;
export function nextRaidTurn(members: RaidMemberState[], from: number): number | null;
