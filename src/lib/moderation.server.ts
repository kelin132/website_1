import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { getCookie, setCookie, deleteCookie, getRequestHeader, setResponseHeaders } from "@tanstack/react-start/server";
import { getDb } from "./db.server";
import { readModerationIdentity, moderationSignalKey } from "./auth.server";
import { activeSuspension, recordAbuseEvent, protectedSignal, recordObservation } from "./abuseCore.mjs";
import { resolveAccountIdentity } from "./accountIdentity.mjs";

const BROWSER_COOKIE = "aidoru_abuse_browser";
// Only enable this behind an edge that REPLACES this header and blocks origin access.
function trustedNetwork(): string | null {
  if (process.env["MODERATION_TRUST_CLOUDFLARE"] !== "true") return null;
  const value = getRequestHeader("cf-connecting-ip")?.trim() || "";
  return isIP(value) ? value : null;
}

export async function moderationStatus() {
  setResponseHeaders(new Headers({ "Cache-Control": "private, no-store", "CDN-Cache-Control": "no-store", Vary: "Cookie" }));
  const user = await readModerationIdentity();
  if (!user) return { signedIn: false, consent: null, suspension: null, serverNow: new Date().toISOString() };
  const db = await getDb(), accountId = String(user._id);
  const [suspension, consentDoc] = await Promise.all([
    activeSuspension(db, accountId), db.collection("moderation_consent").findOne({ _id: accountId } as never),
  ]);
  const consent = typeof consentDoc?.["allowed"] === "boolean" ? consentDoc["allowed"] : null;
  // No fingerprint, user agent, raw IP, or phone-derived network information is saved.
  const browser = getCookie(BROWSER_COOKIE);
  if (consent && browser && /^[0-9a-f-]{36}$/.test(browser)) {
    try {
      await recordObservation(db, { accountId, kind: "browser", hash: protectedSignal(moderationSignalKey(), "browser", browser) });
      const network = trustedNetwork();
      if (network) await recordObservation(db, { accountId, kind: "network", hash: protectedSignal(moderationSignalKey(), "network", network) });
    } catch { console.warn("[moderation] Optional privacy-approved signal unavailable."); }
  }
  return { signedIn: true, consent, serverNow: new Date().toISOString(),
    suspension: suspension ? { reason: suspension.reason, endsAt: new Date(suspension.endsAt).toISOString() } : null };
}

export async function updateModerationConsent(allowed: boolean) {
  setResponseHeaders(new Headers({ "Cache-Control": "private, no-store", "CDN-Cache-Control": "no-store", Vary: "Cookie" }));
  const user = await readModerationIdentity();
  if (!user) throw new Error("Not signed in.");
  const db = await getDb(), accountId = String(user._id);
  await db.collection("moderation_consent").updateOne({ _id: accountId } as never,
    { $set: { allowed, policyVersion: 1, updatedAt: new Date() } }, { upsert: true });
  if (allowed) {
    const old = getCookie(BROWSER_COOKIE);
    setCookie(BROWSER_COOKIE, old && /^[0-9a-f-]{36}$/.test(old) ? old : randomUUID(), {
      httpOnly: true, sameSite: "strict", secure: process.env["NODE_ENV"] === "production",
      path: "/", maxAge: 7 * 86400,
    });
  } else {
    deleteCookie(BROWSER_COOKIE, { path: "/" });
    await db.collection("abuse_observations").deleteMany({ accountId });
  }
  return { consent: allowed };
}

/** Trusted server-side hooks only; no client-supplied scores, peers or event types. */
export async function monitorWebsiteAction(event: Record<string, unknown>) {
  if (!event["actorId"] || !event["eventKey"]) return;
  try {
    const db = await getDb();
    const actor = await resolveAccountIdentity(db, String(event["actorId"]));
    const peer = event["peerId"] ? await resolveAccountIdentity(db, String(event["peerId"])) : null;
    await recordAbuseEvent(db, { ...event, source: "website",
      actorId: String(actor.accountId || actor.account?._id || event["actorId"]),
      peerId: peer ? String(peer.accountId || peer.account?._id || event["peerId"]) : null,
      actorCreatedAt: actor.account?.["createdAt"] || event["actorCreatedAt"] || null });
  }
  catch { console.warn("[moderation] A persisted game event could not be recorded."); }
}
