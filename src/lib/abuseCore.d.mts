export type Suspension = {
  _id: string; accountId: string; reason: string; ownerId: string;
  status: string; startedAt: Date; endsAt: Date; expiresAt: Date;
};
export const DAY: number;
export const POLICY_VERSION: number;
export function ensureAbuseIndexes(db: any): Promise<unknown>;
export function evaluateAbuse(events: any[], now?: number): any[];
export function recordAbuseEvent(db: any, event: Record<string, unknown>, now?: number): Promise<void>;
export function protectedSignal(secret: Uint8Array, kind: string, value: string, now?: number): string;
export function recordObservation(db: any, input: { accountId: string; kind: string; hash: string }, now?: number): Promise<void>;
export function activeSuspension(db: any, accountId: string, now?: number): Promise<Suspension | null>;
export function reviewAccount(db: any, accountId: string, now?: number): Promise<any>;
export function suspendAccount(db: any, accountId: string, ownerId: string, reason: string, now?: number): Promise<Suspension>;
export function restoreAccount(db: any, accountId: string, ownerId: string, now?: number): Promise<void>;
