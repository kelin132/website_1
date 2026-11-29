# Website safety signals and temporary suspensions

The website and both bots share owner-reviewed moderation through the existing
MongoDB database. No detector automatically suspends accounts. Verified account
links are normal and are used to resolve one account consistently across platforms.

Protected actions check `account_suspensions` on the server, not just in the UI.
The global suspension screen shows only the signed-in account's owner-recorded
reason and persisted deadline, with a live countdown and logout. There is no
appeal/ticket form or reset-on-refresh timer. At 72 hours authorization automatically
allows access again unless a separate permanent ban still applies.

## Optional supporting signals

Each account must explicitly allow optional signals. Declining does not block
gameplay. The always-accessible “Safety privacy settings” control allows withdrawal.
Withdrawal deletes that account's observations, including for suspended users.

- A random first-party browser cookie, HttpOnly, SameSite=Strict, seven-day lifetime.
- If a trusted edge is configured, the network used for website requests.
- Both are HMAC protected with domain separation and daily rotation using the
  existing `SESSION_SECRET`; no new credential is needed.
- Only the protected hash, account ID, kind, and timestamps are stored.
- No raw IP, user agent, hardware fingerprint, browser ID, or phone-derived IP
  is persisted in observations.
- Observations expire after seven days and cannot create behavioral flags or bans.
  Shared households, schools, mobile carriers and devices make matches ambiguous.

Consent preferences are stored separately per account. Never enable collection
for accounts that have not opted in. Consent is not an admission of abuse.

## Network support is OFF by default

`MODERATION_TRUST_CLOUDFLARE=true` permits reading `CF-Connecting-IP` only when the
application is actually behind Cloudflare AND direct origin access is blocked.
The edge must replace incoming client-supplied forwarding headers.
Do not set this on an unverified proxy or a publicly reachable origin: clients
could otherwise spoof the header. The application never trusts X-Forwarded-For.
Without this setting only consented browser support signals are recorded.
Do not ask users to provide IPs in chat or try to obtain them from WhatsApp/Discord.

## Review workflow

Use the configured owner's private bot chat:

```
.bans flags
.bans active
.bans show <account>
.bans dismiss <flag-id>
.bans suspend <account> <specific reviewed reason>
.bans restore <account>
```

Suspension lasts 72 hours from the owner's action, enforced on both bots and the
website. Existing permanent bans are independent. Owner decisions are audited.
Game events are retained seven days, flags 30 days, and owner audit records about
90 days. Old evidence is not fabricated after it expires.
The website records successful daily claims and persisted PvP results; bot hooks
record donations, card trades/gifts, Pokémon/pet gifts and their rewards/battles.
Rules are documented in the bot moderation guides. No historical backfill runs.

Keep `src/lib/abuseCore.mjs` identical to each bot's `lib/abuseCore.mjs`.
Run `node --test scripts/abuse-policy.test.mjs`.
