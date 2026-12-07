import { randomInt, randomUUID } from "node:crypto";
import { currentUserId, findUserById, requireUser } from "./auth.server";
import { getDb, type UserDoc } from "./db.server";
import type { GiveawayBoard, GiveawayWinner } from "./giveaways";

type GiveawayEntry = GiveawayWinner & {
  userId: string;
  joinedAt: Date;
};

type GiveawayDoc = {
  _id: "current";
  id: string;
  reward: string;
  status: "active" | "ended";
  endsAt: Date;
  createdAt: Date;
  endedAt: Date | null;
  createdBy: string;
  entries: GiveawayEntry[];
  winner: GiveawayEntry | null;
};

const CURRENT_GIVEAWAY_ID = "current";
const MAX_GIVEAWAY_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

function identityValues(user: Partial<UserDoc>): string[] {
  return [
    user._id,
    user.userId,
    user.phoneNumber,
    user.phone,
    user.whatsappNumber,
    user.whatsappId,
    user.whatsappJid,
    user.jid,
    user.userJid,
    user.sender,
  ]
    .filter(
      (value): value is NonNullable<typeof value> =>
        value !== undefined && value !== null,
    )
    .map(String)
    .filter(Boolean);
}

function canManageGiveaways(user: Partial<UserDoc>): boolean {
  if (Number(user.staffLevel ?? 0) >= 3) return true;
  const configuredDigits = String(
    process.env["AUCTION_ADMIN_PHONE"] || process.env["OWNER_NUMBER"] || "",
  ).replace(/\D/g, "");
  return Boolean(
    configuredDigits &&
    identityValues(user).some(
      (value) =>
        value.split("@")[0]?.split(":")[0]?.replace(/\D/g, "") ===
        configuredDigits,
    ),
  );
}

async function requireGiveawayManager(): Promise<UserDoc & { _id: string }> {
  const user = await requireUser();
  if (!canManageGiveaways(user)) {
    throw new Error(
      "Only the giveaway owner or a level-3 admin can manage giveaways.",
    );
  }
  return user;
}

function displayName(user: Partial<UserDoc>): string {
  return String(
    (user as unknown as Record<string, unknown>)["displayName"] ||
      user.name ||
      user.username ||
      user.pushName ||
      user.notifyName ||
      "Trainer",
  )
    .trim()
    .slice(0, 48);
}

function profilePictureUrl(user: Partial<UserDoc>): string | null {
  const record = user as unknown as Record<string, unknown>;
  const value = [
    user.profilePictureUrl,
    record["avatarUrl"],
    record["profileImage"],
    record["profilePic"],
    record["pfp"],
    record["imageUrl"],
    record["image"],
  ].find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );
  if (!value) return null;
  const avatar = value.trim();
  return avatar.length <= 16_000 &&
    /^(https?:\/\/|\/|data:image\/)/i.test(avatar)
    ? avatar
    : null;
}

function toIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString();
}

async function giveaways() {
  return (await getDb()).collection<GiveawayDoc>("web_giveaways");
}

async function settleIfExpired(
  doc: GiveawayDoc,
  collection: Awaited<ReturnType<typeof giveaways>>,
): Promise<GiveawayDoc> {
  if (doc.status !== "active" || doc.endsAt.getTime() > Date.now()) return doc;

  const winner =
    doc.entries.length > 0
      ? (doc.entries[randomInt(0, doc.entries.length)] ?? null)
      : null;
  const endedAt = new Date();
  const result = await collection.updateOne(
    {
      _id: CURRENT_GIVEAWAY_ID,
      id: doc.id,
      status: "active",
      $expr: { $lte: ["$endsAt", "$$NOW"] },
    },
    { $set: { status: "ended", winner, endedAt } },
  );

  if (result.modifiedCount === 1) {
    return { ...doc, status: "ended", winner, endedAt };
  }
  return (await collection.findOne({ _id: CURRENT_GIVEAWAY_ID })) ?? doc;
}

function publicWinner(entry: GiveawayEntry | null): GiveawayWinner | null {
  return entry ? { name: entry.name, avatarUrl: entry.avatarUrl } : null;
}

export async function fetchGiveawayBoard(): Promise<GiveawayBoard> {
  const viewerId = await currentUserId();
  const [collection, viewer] = await Promise.all([
    giveaways(),
    viewerId ? findUserById(viewerId) : Promise.resolve(null),
  ]);
  let doc = await collection.findOne({ _id: CURRENT_GIVEAWAY_ID });
  if (doc) doc = await settleIfExpired(doc, collection);

  return {
    giveaway: doc
      ? {
          id: doc.id,
          reward: doc.reward,
          status: doc.status,
          endsAt: toIso(doc.endsAt),
          createdAt: toIso(doc.createdAt),
          endedAt: doc.endedAt ? toIso(doc.endedAt) : null,
          participantCount: doc.entries.length,
          joined: Boolean(
            viewer &&
            doc.entries.some((entry) => entry.userId === String(viewer._id)),
          ),
          winner: publicWinner(doc.winner),
        }
      : null,
    canManage: Boolean(viewer && canManageGiveaways(viewer)),
    serverNow: Date.now(),
  };
}

export async function createGiveaway(input: {
  reward: string;
  endsAt: string;
}) {
  const owner = await requireGiveawayManager();
  const reward = input.reward.trim();
  if (!reward || reward.length > 120) {
    throw new Error("Enter a reward between 1 and 120 characters.");
  }

  const endsAt = new Date(input.endsAt);
  const now = Date.now();
  const duration = endsAt.getTime() - now;
  if (!Number.isFinite(endsAt.getTime()) || duration < 60_000) {
    throw new Error("Choose an end time at least one minute from now.");
  }
  if (duration > MAX_GIVEAWAY_DURATION_MS) {
    throw new Error("A giveaway can run for up to 30 days.");
  }

  const collection = await giveaways();
  const previous = await collection.findOne({ _id: CURRENT_GIVEAWAY_ID });
  if (previous) {
    const settled = await settleIfExpired(previous, collection);
    throw new Error(
      settled.status === "active"
        ? "A giveaway is already running. Let it finish first."
        : "Delete the previous giveaway before creating another.",
    );
  }

  const giveaway: GiveawayDoc = {
    _id: CURRENT_GIVEAWAY_ID,
    id: randomUUID(),
    reward,
    status: "active",
    endsAt,
    createdAt: new Date(),
    endedAt: null,
    createdBy: String(owner._id),
    entries: [],
    winner: null,
  };

  try {
    await collection.insertOne(giveaway);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      throw new Error(
        "A giveaway was just created. Refresh the page to see it.",
      );
    }
    throw error;
  }
  return fetchGiveawayBoard();
}

export async function joinGiveaway(giveawayId: string) {
  const user = await requireUser();
  const userId = String(user._id);
  const collection = await giveaways();
  const entry: GiveawayEntry = {
    userId,
    name: displayName(user),
    avatarUrl: profilePictureUrl(user),
    joinedAt: new Date(),
  };
  const result = await collection.updateOne(
    {
      _id: CURRENT_GIVEAWAY_ID,
      id: giveawayId,
      status: "active",
      "entries.userId": { $ne: userId },
      $expr: { $gt: ["$endsAt", "$$NOW"] },
    },
    { $push: { entries: entry } },
  );

  if (result.modifiedCount === 1) return fetchGiveawayBoard();

  const current = await collection.findOne({ _id: CURRENT_GIVEAWAY_ID });
  if (
    current?.id === giveawayId &&
    current.entries.some((existing) => existing.userId === userId)
  ) {
    return fetchGiveawayBoard();
  }
  if (current) await settleIfExpired(current, collection);
  throw new Error("This giveaway has ended or is no longer available.");
}

export async function deleteEndedGiveaway(giveawayId: string) {
  await requireGiveawayManager();
  const collection = await giveaways();
  const result = await collection.deleteOne({
    _id: CURRENT_GIVEAWAY_ID,
    id: giveawayId,
    status: "ended",
  });
  if (!result.deletedCount) {
    throw new Error("Only a finished giveaway can be deleted.");
  }
  return fetchGiveawayBoard();
}
