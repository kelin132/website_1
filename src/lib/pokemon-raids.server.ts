import { ObjectId, type Collection, type Document } from "mongodb";
import { requireUser } from "./auth.server";
import { getDb, type WebBattlePokemonDoc } from "./db.server";
import { loadTrainerSnapshot, resolveBattleJid } from "./battle.server";
import { collectionOwnershipQuery, identityVariants, resolveUserIdentityKeys } from "./userIdentity";
import type { BattlePokemon, PokemonRaidRoom, PokemonRaidSummary } from "./game";
import { calculateRaidDamage, isSupportedRaidAction, nextRaidTurn, raidEffectiveness } from "./raid-combat.mjs";

export const RAID_BOSSES = [
  { id: "dialga", name: "Dialga", pokedexId: 483, level: 100, types: ["steel", "dragon"], image: "/raid-bosses/dialga.gif", hp: 24_000, xpReward: 12_000, color: "#2dd4bf" },
  { id: "rayquaza", name: "Rayquaza", pokedexId: 384, level: 100, types: ["dragon", "flying"], image: "/raid-bosses/rayquaza.gif", hp: 25_000, xpReward: 12_000, color: "#34d399" },
  { id: "zekrom", name: "Zekrom", pokedexId: 644, level: 100, types: ["dragon", "electric"], image: "/raid-bosses/zekrom.gif", hp: 26_000, xpReward: 12_000, color: "#38bdf8" },
  { id: "kyurem", name: "Kyurem", pokedexId: 646, level: 100, types: ["dragon", "ice"], image: "/raid-bosses/kyurem.gif", hp: 25_000, xpReward: 12_000, color: "#a78bfa" },
] as const;

type RaidMember = {
  id: string;
  name: string;
  avatarUrl: string | null;
  party: WebBattlePokemonDoc[];
  activeIndex: number;
  eliminated: boolean;
};
type RaidDoc = Document & {
  _id: string;
  code: string;
  status: "waiting" | "active" | "won" | "lost";
  teamSize: 2 | 4;
  boss: { id: string; name: string; pokedexId: number; level: number; types: string[]; imageUrl: string; hp: number; maxHp: number; xpReward: number; color: string };
  members: RaidMember[];
  spectators: string[];
  turnIndex: number | null;
  round: number;
  log: string[];
  winnerIds: string[];
  rewardGranted: boolean;
  version: number;
  createdAt: Date;
  lastActionAt: Date;
  expiresAt: Date;
};

const RAID_TTL_MS = 2 * 60 * 60 * 1000;
const RAID_FINISHED_TTL_MS = 30 * 60 * 1000;
const RAID_XP_REWARD = 12_000;
async function raidCollection(): Promise<Collection<RaidDoc>> {
  const db = await getDb();
  return db.collection<RaidDoc>("web_pokemon_raids");
}

function roomCode() {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 6).toUpperCase();
}

function mongoId(id: string) {
  return ObjectId.isValid(id) ? new ObjectId(id) : id;
}

function safeName(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 32) : fallback;
}

function membersAlive(room: RaidDoc) {
  return room.members.map((member, index) => ({ member, index }))
    .filter(({ member }) => !member.eliminated && member.party.some((pokemon) => pokemon.hp > 0));
}

function formatLog(room: RaidDoc, message: string) {
  room.log = [...room.log, message].slice(-60);
}

function activePokemon(member: RaidMember) {
  const active = member.party[member.activeIndex];
  return active && active.hp > 0 ? active : null;
}

function serialize(room: RaidDoc, joinedAs: PokemonRaidRoom["joinedAs"], currentMemberIndex: number | null = null): PokemonRaidRoom {
  return {
    id: room._id,
    code: room.code,
    status: room.status,
    teamSize: room.teamSize,
    boss: { ...room.boss },
    members: room.members.map((member) => ({
      name: member.name,
      avatarUrl: member.avatarUrl,
      party: member.party as BattlePokemon[],
      activeIndex: member.activeIndex,
      eliminated: member.eliminated,
    })),
    spectators: room.spectators.length,
    turnIndex: room.turnIndex,
    round: room.round,
    log: room.log,
    lastActionAt: room.lastActionAt.toISOString(),
    joinedAs,
    currentMemberIndex,
    expiresAt: room.expiresAt.toISOString(),
  };
}

function summary(room: RaidDoc): PokemonRaidSummary {
  return {
    id: room._id,
    code: room.code,
    status: room.status,
    teamSize: room.teamSize,
    boss: { id: room.boss.id, name: room.boss.name, imageUrl: room.boss.imageUrl, color: room.boss.color },
    members: room.members.map(({ name, avatarUrl, eliminated }) => ({ name, avatarUrl, eliminated })),
    spectators: room.spectators.length,
    lastActionAt: room.lastActionAt.toISOString(),
  };
}

async function getRoom(reference: string) {
  const rooms = await raidCollection();
  const room = await rooms.findOne({ $or: [{ _id: reference }, { code: reference.toUpperCase() }] });
  if (!room || room.expiresAt.getTime() <= Date.now()) {
    if (room) await rooms.deleteOne({ _id: room._id, version: room.version });
    throw new Error("That raid has expired or does not exist.");
  }
  return room;
}

async function currentUser() {
  const user = await requireUser() as unknown as Record<string, unknown>;
  const jid = await resolveBattleJid(user);
  return { user, jid, identities: identityVariants(jid) };
}

async function loadMember(jid: string): Promise<RaidMember> {
  const trainer = await loadTrainerSnapshot(jid, undefined, undefined, { partyOnly: true });
  const party = trainer.party.map((pokemon) => ({
    ...pokemon,
    moves: pokemon.moves.filter((move) => move.power > 0).slice(0, 4),
  }));
  for (const pokemon of party) {
    if (!pokemon.moves.length) pokemon.moves = [{ name: "Tackle", type: "normal", power: 40, accuracy: 100, pp: 35, priority: 0 }];
  }
  const firstHealthy = party.findIndex((pokemon) => pokemon.hp > 0);
  if (firstHealthy < 0) throw new Error("Bring at least one healthy Pokémon to a raid.");
  return { id: trainer.id, name: safeName(trainer.name, "Trainer"), avatarUrl: trainer.avatarUrl, party, activeIndex: firstHealthy, eliminated: false };
}

export async function listPokemonRaids(): Promise<PokemonRaidSummary[]> {
  await currentUser();
  const rooms = await raidCollection();
  const now = new Date();
  await rooms.deleteMany({ status: { $in: ["won", "lost"] }, expiresAt: { $lte: now } });
  return (await rooms.find({ status: { $in: ["waiting", "active"] }, expiresAt: { $gt: now } })
    .sort({ lastActionAt: -1 }).limit(12).toArray() as unknown as RaidDoc[]).map(summary);
}

export async function createPokemonRaid(input: { bossId: string; teamSize: 2 | 4 }) {
  const { jid } = await currentUser();
  const boss = RAID_BOSSES.find((candidate) => candidate.id === input.bossId);
  if (!boss) throw new Error("Choose one of the available raid bosses.");
  const member = await loadMember(jid);
  if (!member.party.some((pokemon) => pokemon.hp > 0)) throw new Error("Your party needs a healthy Pokémon before you start.");
  const rooms = await raidCollection();
  const aliases = identityVariants(jid);
  const existing = await rooms.findOne({ status: { $in: ["waiting", "active"] }, "members.id": { $in: aliases } }) as RaidDoc | null;
  if (existing) {
    const index = existing.members.findIndex((member) => identityVariants(member.id).some((id) => aliases.includes(id)));
    return serialize(existing, "player", index >= 0 ? index : 0);
  }
  let code = roomCode();
  while (await rooms.findOne({ code })) code = roomCode();
  const now = new Date();
  const room: RaidDoc = {
    _id: `raid-${globalThis.crypto.randomUUID()}`,
    code,
    status: "waiting",
    teamSize: input.teamSize,
    boss: { id: boss.id, name: boss.name, pokedexId: boss.pokedexId, level: boss.level, types: [...boss.types], imageUrl: boss.image, hp: boss.hp * (input.teamSize / 2), maxHp: boss.hp * (input.teamSize / 2), xpReward: RAID_XP_REWARD, color: boss.color },
    members: [member],
    spectators: [],
    turnIndex: null,
    round: 0,
    log: [`${member.name} opened a ${input.teamSize}-trainer raid against ${boss.name}. Waiting for the team.`],
    winnerIds: [],
    rewardGranted: false,
    version: 1,
    createdAt: now,
    lastActionAt: now,
    expiresAt: new Date(now.getTime() + RAID_TTL_MS),
  };
  await rooms.insertOne(room as never);
  return serialize(room, "player", 0);
}

export async function joinPokemonRaid(reference: string) {
  const { jid } = await currentUser();
  const member = await loadMember(jid);
  const rooms = await raidCollection();
  const room = await getRoom(reference);
  if (room.status !== "waiting") throw new Error("This raid has already started. Watch it from the live list instead.");
  const identities = identityVariants(jid);
  const alreadyJoined = room.members.findIndex((candidate) => identityVariants(candidate.id).some((id) => identities.includes(id)));
  if (alreadyJoined >= 0) return serialize(room, "player", alreadyJoined);
  if (room.members.length >= room.teamSize) throw new Error("This raid team is full.");
  const now = new Date();
  const starts = room.members.length + 1 === room.teamSize;
  const joinMessage = starts ? `${member.name} joined. The ${room.boss.name} raid is live!` : `${member.name} joined the team. ${room.teamSize - room.members.length - 1} seat${room.teamSize - room.members.length - 1 === 1 ? "" : "s"} remain.`;
  const result = await rooms.findOneAndUpdate(
    { _id: room._id, status: "waiting", version: room.version, "members.id": { $nin: identities }, $expr: { $lt: [{ $size: "$members" }, "$teamSize"] } } as never,
    {
      $push: { members: member, log: { $each: [joinMessage], $slice: -60 } },
      $set: { status: starts ? "active" : "waiting", turnIndex: starts ? 0 : null, lastActionAt: now, expiresAt: new Date(now.getTime() + RAID_TTL_MS) },
      $inc: { version: 1 },
    } as never,
    { returnDocument: "after" },
  );
  const updated = result as unknown as RaidDoc | null;
  if (!updated) throw new Error("Another trainer joined just before you. Refresh the raid list and try again.");
  return serialize(updated, "player", updated.members.length - 1);
}

export async function getPokemonRaid(reference: string): Promise<PokemonRaidRoom> {
  const { jid } = await currentUser();
  let room = await getRoom(reference);
  const identities = identityVariants(jid);
  const currentMemberIndex = room.members.findIndex((member) => identityVariants(member.id).some((id) => identities.includes(id)));
  const joinedAs = currentMemberIndex >= 0 ? "player" : "spectator";
  if (joinedAs === "spectator" && !room.spectators.includes(jid)) {
    const rooms = await raidCollection();
    await rooms.updateOne({ _id: room._id }, { $addToSet: { spectators: jid } } as never);
    room = await getRoom(reference);
  }
  if (room.status === "won" && !room.rewardGranted) {
    await grantRaidRewards(room);
    room = await getRoom(reference);
  }
  return serialize(room, joinedAs, currentMemberIndex >= 0 ? currentMemberIndex : null);
}

async function persistMemberHealth(member: RaidMember) {
  const db = await getDb();
  const aliases = await resolveUserIdentityKeys(db, { _id: member.id });
  const owned = db.collection("pokemon_owned");
  await Promise.all(member.party.map((pokemon) => owned.updateOne(
    { _id: mongoId(pokemon.id), ...collectionOwnershipQuery(aliases, ["ownerJid", "owner", "userId"]) } as never,
    { $set: { hp: pokemon.hp } } as never,
  )));
}

function experienceNeeded(level: number) {
  return level >= 100 ? 0 : Math.floor(80 + level * 20 + 8 * Math.pow(level, 1.8));
}

async function awardRaidPokemonXp(raidId: string, member: RaidMember, snapshot: WebBattlePokemonDoc) {
  const db = await getDb();
  const aliases = await resolveUserIdentityKeys(db, { _id: member.id });
  const collection = db.collection("pokemon_owned");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const owned = await collection.findOne({
      _id: mongoId(snapshot.id),
      ...collectionOwnershipQuery(aliases, ["ownerJid", "owner", "userId"]),
    } as never) as Record<string, unknown> | null;
    if (!owned) return;
    if (Array.isArray(owned["raidRewardIds"]) && (owned["raidRewardIds"] as unknown[]).includes(raidId)) {
      snapshot.level = Math.max(1, Math.floor(Number(owned["level"]) || 1));
      snapshot.xp = Math.max(0, Number(owned["xp"] ?? owned["exp"]) || 0);
      snapshot.xpNeeded = Math.max(1, Number(owned["xpNeeded"] ?? owned["expNeeded"]) || experienceNeeded(snapshot.level));
      return;
    }
    const previousLevel = Math.max(1, Math.floor(Number(owned["level"]) || 1));
    let level = previousLevel;
    let xp = Math.max(0, Number(owned["xp"] ?? owned["exp"]) || 0) + RAID_XP_REWARD;
    while (level < 100 && xp >= experienceNeeded(level)) { xp -= experienceNeeded(level); level += 1; }
    const scale = (value: number) => Math.max(1, Math.floor(value / (1 + previousLevel * .05) * (1 + level * .05)));
    const update = await collection.updateOne(
      { _id: owned["_id"], level: owned["level"] ?? { $exists: false }, xp: owned["xp"] ?? { $exists: false }, exp: owned["exp"] ?? { $exists: false }, raidRewardIds: { $ne: raidId }, ...collectionOwnershipQuery(aliases, ["ownerJid", "owner", "userId"]) } as never,
      { $set: {
        level,
        xp: level >= 100 ? 0 : xp,
        xpNeeded: experienceNeeded(level),
        ...(level > previousLevel ? { maxHp: scale(Number(owned["maxHp"]) || snapshot.maxHp), attack: scale(Number(owned["attack"]) || snapshot.attack), defense: scale(Number(owned["defense"]) || snapshot.defense), speed: scale(Number(owned["speed"]) || snapshot.speed) } : {}),
      }, $push: { raidRewardIds: { $each: [raidId], $slice: -40 } } } as never,
    );
    if (update.modifiedCount) {
      snapshot.level = level;
      snapshot.xp = level >= 100 ? 0 : xp;
      snapshot.xpNeeded = experienceNeeded(level);
      if (level > previousLevel) {
        const scale = (value: number) => Math.max(1, Math.floor(value / (1 + previousLevel * .05) * (1 + level * .05)));
        snapshot.maxHp = scale(Number(owned["maxHp"]) || snapshot.maxHp);
        snapshot.attack = scale(Number(owned["attack"]) || snapshot.attack);
        snapshot.defense = scale(Number(owned["defense"]) || snapshot.defense);
        snapshot.speed = scale(Number(owned["speed"]) || snapshot.speed);
      }
      return;
    }
  }
}

async function grantRaidRewards(room: RaidDoc) {
  if (room.status !== "won") return;
  const db = await getDb();
  await Promise.all(room.members.map(async (member) => Promise.all(member.party.map((pokemon) => awardRaidPokemonXp(room._id, member, pokemon)))));
  const rooms = await raidCollection();
  const log = [...room.log, ...room.members.flatMap((member) => member.party.map((pokemon) => `${pokemon.displayName} earned ${RAID_XP_REWARD.toLocaleString()} Pokémon XP from the raid.`))].slice(-60);
  await rooms.updateOne({ _id: room._id, status: "won" }, { $set: { rewardGranted: true, members: room.members, log } } as never);
  room.rewardGranted = true;
  room.log = log;
}

export async function performPokemonRaidAction(input: { reference: string; type: "move" | "switch"; moveIndex?: number; pokemonIndex?: number }): Promise<PokemonRaidRoom> {
  if (!isSupportedRaidAction(input)) {
    throw new Error("Only moves and Pokémon switches are allowed. Healing items are disabled in raids.");
  }
  const { jid } = await currentUser();
  const rooms = await raidCollection();
  const room = await getRoom(input.reference);
  if (room.status !== "active" || room.turnIndex === null) throw new Error("This raid is not taking turns right now.");
  const identities = identityVariants(jid);
  const memberIndex = room.members.findIndex((member) => identityVariants(member.id).some((id) => identities.includes(id)));
  if (memberIndex < 0) throw new Error("Only trainers in this raid can choose a move.");
  if (room.turnIndex !== memberIndex) throw new Error(`Waiting for ${room.members[room.turnIndex]?.name ?? "the next trainer"} to choose a turn.`);
  const next = structuredClone(room) as RaidDoc;
  const member = next.members[memberIndex];
  if (!member) throw new Error("That trainer is no longer in this raid.");
  const active = activePokemon(member);
  if (!active) throw new Error("Your active Pokémon has fainted. Select a healthy party member.");
  if (input.type === "switch") {
    const replacement = member.party[input.pokemonIndex ?? -1];
    if (!replacement || replacement.hp <= 0) throw new Error("Choose a healthy Pokémon from your party.");
    if (member.activeIndex === input.pokemonIndex) throw new Error("That Pokémon is already active.");
    member.activeIndex = input.pokemonIndex!;
    formatLog(next, `${member.name} switched to ${replacement.displayName}.`);
  } else {
    const move = active.moves[input.moveIndex ?? -1];
    if (!move || move.power <= 0) throw new Error("Choose one of the active Pokémon's damaging moves.");
    const damage = calculateRaidDamage(active, next.boss.types, 220, move.power, move.type);
    next.boss.hp = Math.max(0, next.boss.hp - damage);
    const type = raidEffectiveness(move.type, next.boss.types);
    formatLog(next, `${member.name}'s ${active.displayName} used ${move.name} for ${damage.toLocaleString()} damage${active.types.includes(move.type) ? " (STAB)" : ""}${type > 1 ? " — super effective!" : type < 1 ? " — not very effective." : ""}`);
  }

  if (next.boss.hp <= 0) {
    next.status = "won";
    next.turnIndex = null;
    next.winnerIds = next.members.filter((candidate) => candidate.party.some((pokemon) => pokemon.hp > 0)).map((candidate) => candidate.id);
    formatLog(next, `${next.boss.name} was defeated! Every raid Pokémon earns ${RAID_XP_REWARD.toLocaleString()} XP.`);
  } else {
    const current = next.members[memberIndex];
    if (!current) throw new Error("That trainer is no longer in this raid.");
    const target = activePokemon(current);
    if (target) {
      const bossPower = 100;
      const bossMoveType = next.boss.types[0] ?? "normal";
      const damage = calculateRaidDamage(
        { ...target, level: next.boss.level, attack: 180, types: next.boss.types } as WebBattlePokemonDoc,
        target.types,
        target.defense,
        bossPower,
        bossMoveType,
      );
      target.hp = Math.max(0, target.hp - damage);
      target.fainted = target.hp <= 0;
      formatLog(next, `${next.boss.name} struck back for ${damage.toLocaleString()} damage${target.fainted ? `. ${target.displayName} fainted!` : "."}`);
      if (target.fainted) {
        const replacementIndex = current.party.findIndex((pokemon) => pokemon.hp > 0);
        if (replacementIndex < 0) {
          current.eliminated = true;
          formatLog(next, `${current.name} is out of usable Pokémon.`);
        } else {
          const replacement = current.party[replacementIndex];
          if (replacement) {
            current.activeIndex = replacementIndex;
            formatLog(next, `${current.name} sends out ${replacement.displayName}.`);
          } else {
            current.eliminated = true;
            formatLog(next, `${current.name} is out of usable Pokémon.`);
          }
        }
      }
    }
    if (!membersAlive(next).length) {
      next.status = "lost";
      next.turnIndex = null;
      formatLog(next, `The raid team ran out of Pokémon. ${next.boss.name} held the arena.`);
    } else {
      const nextIndex = nextRaidTurn(next.members, memberIndex);
      next.turnIndex = nextIndex;
      next.round += 1;
      if (nextIndex !== null && next.members[nextIndex]) formatLog(next, `${next.members[nextIndex].name} is up next.`);
    }
  }
  next.version += 1;
  next.lastActionAt = new Date();
  next.expiresAt = new Date(Date.now() + (next.status === "won" || next.status === "lost" ? RAID_FINISHED_TTL_MS : RAID_TTL_MS));
  const saved = await rooms.replaceOne({ _id: room._id, version: room.version } as never, next as never);
  if (!saved.modifiedCount) throw new Error("Another action arrived first. Refresh the raid and take the current trainer's turn.");
  await persistMemberHealth(member);
  if (next.status === "won") await grantRaidRewards(next);
  return serialize(next, "player", memberIndex);
}
