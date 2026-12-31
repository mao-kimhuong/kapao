import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, rows, schema } from "../db";
import { listCategories, type Category } from "./categories";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactions,
  updateTransaction,
  type Transaction,
} from "./transactions";
import { getWallet, type Wallet } from "./wallets";

const { walletMembers, walletInvites } = schema;

// Sharing changes the isolation rule, so it has one door: walletAccess().
//
// A shared wallet stays in its owner's books. Its records keep
// user_id = owner (so every per-user service and report stays as it was) and
// created_by = the member who wrote one. Members reach the wallet only through
// the functions in this file, and every one of them starts with
// requireWalletAccess(). Someone without access gets "not_found", so they
// cannot even learn that the wallet exists.

export type WalletRole = "owner" | "editor" | "viewer";
export type Need = "view" | "add" | "manage";

const ALLOWED: Record<Need, WalletRole[]> = {
  view: ["owner", "editor", "viewer"],
  add: ["owner", "editor"],
  manage: ["owner"],
};

export const INVITE_DAYS = 7;
export const MAX_MEMBERS = 10;

export type WalletAccess = { walletId: string; ownerId: string; role: WalletRole; archived: boolean };

/** What the actor may do with a wallet, or null when they have no access at all. */
export async function walletAccess(actorId: string, walletId: string): Promise<WalletAccess | null> {
  checkUserId(actorId);
  if (!idSchema.safeParse(walletId).success) return null;
  const [row] = await rows<{ ownerId: string; role: WalletRole; archived: boolean }>(sql`
    select w.user_id as "ownerId",
      case when w.user_id = ${actorId}::uuid then 'owner' else m.role end as role,
      w.archived_at is not null as archived
    from wallets w
    left join wallet_members m on m.wallet_id = w.id and m.user_id = ${actorId}::uuid
    where w.id = ${walletId}::uuid and (w.user_id = ${actorId}::uuid or m.user_id is not null)`);
  return row ? { walletId, ownerId: row.ownerId, role: row.role, archived: row.archived } : null;
}

/**
 * The only permission check for shared wallets. No access: "not_found".
 * Access but not enough: "not_allowed". Adding needs an active wallet.
 */
export async function requireWalletAccess(actorId: string, walletId: string, need: Need): Promise<WalletAccess> {
  const access = await walletAccess(actorId, walletId);
  if (!access) throw new ServiceError("not_found");
  if (!ALLOWED[need].includes(access.role)) throw new ServiceError("not_allowed");
  if (need === "add" && access.archived) throw new ServiceError("not_allowed");
  return access;
}

// Members

export type Member = { userId: string; name: string; role: WalletRole };

/** The owner first, then members. Anyone with access may see who else has it. */
export async function listMembers(actorId: string, walletId: string): Promise<Member[]> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  return rows<Member>(sql`
    select u.id as "userId", u.name, 'owner' as role
    from neon_auth."user" u where u.id = ${access.ownerId}::uuid
    union all
    select m.user_id as "userId", u.name, m.role
    from wallet_members m join neon_auth."user" u on u.id = m.user_id
    where m.wallet_id = ${walletId}::uuid`).then((list) =>
    list.sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : a.name.localeCompare(b.name))),
  );
}

const roleSchema = z.enum(schema.WALLET_ROLES);

export async function setMemberRole(actorId: string, walletId: string, memberId: string, role: unknown): Promise<void> {
  await requireWalletAccess(actorId, walletId, "manage");
  const r = parse(roleSchema, role);
  if (!idSchema.safeParse(memberId).success) throw new ServiceError("not_found");
  const updated = await db()
    .update(walletMembers)
    .set({ role: r, updatedAt: new Date() })
    .where(and(eq(walletMembers.walletId, walletId), eq(walletMembers.userId, memberId)))
    .returning({ userId: walletMembers.userId });
  if (updated.length === 0) throw new ServiceError("not_found");
}

export async function removeMember(actorId: string, walletId: string, memberId: string): Promise<void> {
  await requireWalletAccess(actorId, walletId, "manage");
  if (!idSchema.safeParse(memberId).success) throw new ServiceError("not_found");
  const deleted = await db()
    .delete(walletMembers)
    .where(and(eq(walletMembers.walletId, walletId), eq(walletMembers.userId, memberId)))
    .returning({ userId: walletMembers.userId });
  if (deleted.length === 0) throw new ServiceError("not_found");
}

/** A member leaves. Records they wrote stay in the owner's books. */
export async function leaveWallet(actorId: string, walletId: string): Promise<void> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  if (access.role === "owner") throw new ServiceError("not_allowed");
  await db().delete(walletMembers).where(and(eq(walletMembers.walletId, walletId), eq(walletMembers.userId, actorId)));
}

// Invitations

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type Invite = { id: string; role: "editor" | "viewer"; expiresAt: string };

/** A single-use invitation link token, valid for 7 days. Only its hash is stored. */
export async function createInvite(
  actorId: string,
  walletId: string,
  role: unknown,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const access = await requireWalletAccess(actorId, walletId, "manage");
  if (access.archived) throw new ServiceError("not_allowed");
  const r = parse(roleSchema, role);
  const [count] = await rows<{ n: number }>(
    sql`select count(*)::int as n from wallet_members where wallet_id = ${walletId}::uuid`,
  );
  if (Number(count.n) >= MAX_MEMBERS) throw new ServiceError("members_full");
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000);
  await db().insert(walletInvites).values({ walletId, userId: actorId, role: r, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
}

/** Invitations that can still be used. Owner only. */
export async function listInvites(actorId: string, walletId: string, now = new Date()): Promise<Invite[]> {
  await requireWalletAccess(actorId, walletId, "manage");
  return rows<Invite>(sql`
    select id, role, expires_at::text as "expiresAt" from wallet_invites
    where wallet_id = ${walletId}::uuid and used_at is null and cancelled_at is null
      and expires_at > ${now.toISOString()}::timestamptz
    order by created_at desc`);
}

export async function cancelInvite(actorId: string, walletId: string, inviteId: string, now = new Date()): Promise<void> {
  await requireWalletAccess(actorId, walletId, "manage");
  if (!idSchema.safeParse(inviteId).success) throw new ServiceError("not_found");
  const cancelled = await db()
    .update(walletInvites)
    .set({ cancelledAt: now })
    .where(and(eq(walletInvites.walletId, walletId), eq(walletInvites.id, inviteId), isNull(walletInvites.usedAt)))
    .returning({ id: walletInvites.id });
  if (cancelled.length === 0) throw new ServiceError("not_found");
}

export type InvitePreview =
  | { status: "ok"; walletName: string; ownerName: string; role: "editor" | "viewer" }
  | { status: "invalid" };

/** What the accept page shows. Any problem (unknown, used, cancelled, expired) reads the same. */
export async function previewInvite(token: string, now = new Date()): Promise<InvitePreview> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { status: "invalid" };
  const [row] = await rows<{ walletName: string; ownerName: string; role: "editor" | "viewer" }>(sql`
    select w.name as "walletName", u.name as "ownerName", i.role
    from wallet_invites i
    join wallets w on w.id = i.wallet_id
    join neon_auth."user" u on u.id = w.user_id
    where i.token_hash = ${hashToken(token)} and i.used_at is null and i.cancelled_at is null
      and i.expires_at > ${now.toISOString()}::timestamptz and w.archived_at is null`);
  return row ? { status: "ok", ...row } : { status: "invalid" };
}

/** Uses an invitation once. Returns the wallet id. */
export async function acceptInvite(actorId: string, token: string, now = new Date()): Promise<string> {
  checkUserId(actorId);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new ServiceError("invite_invalid");
  const hash = hashToken(token);
  const [invite] = await rows<{ walletId: string; ownerId: string; role: "editor" | "viewer" }>(sql`
    select i.wallet_id as "walletId", w.user_id as "ownerId", i.role
    from wallet_invites i join wallets w on w.id = i.wallet_id
    where i.token_hash = ${hash} and i.used_at is null and i.cancelled_at is null
      and i.expires_at > ${now.toISOString()}::timestamptz and w.archived_at is null`);
  if (!invite) throw new ServiceError("invite_invalid");
  if (invite.ownerId === actorId) throw new ServiceError("invite_own");
  const [count] = await rows<{ n: number }>(
    sql`select count(*)::int as n from wallet_members where wallet_id = ${invite.walletId}::uuid and user_id <> ${actorId}::uuid`,
  );
  if (Number(count.n) >= MAX_MEMBERS) throw new ServiceError("members_full");

  // Claim it in one statement, so the same link cannot be used twice
  const claimed = await db()
    .update(walletInvites)
    .set({ usedAt: now, usedBy: actorId })
    .where(and(eq(walletInvites.tokenHash, hash), isNull(walletInvites.usedAt), isNull(walletInvites.cancelledAt)))
    .returning({ id: walletInvites.id });
  if (claimed.length === 0) throw new ServiceError("invite_invalid");
  await db()
    .insert(walletMembers)
    .values({ walletId: invite.walletId, userId: actorId, role: invite.role })
    .onConflictDoUpdate({
      target: [walletMembers.walletId, walletMembers.userId],
      set: { role: invite.role, updatedAt: now },
    });
  return invite.walletId;
}

// Shared wallets as a member sees them

export type SharedWallet = { wallet: Wallet; role: WalletRole; ownerName: string };

/** Wallets other people shared with the actor. */
export async function listSharedWithMe(actorId: string): Promise<SharedWallet[]> {
  checkUserId(actorId);
  const found = await rows<{ walletId: string; ownerId: string; ownerName: string; role: WalletRole }>(sql`
    select m.wallet_id as "walletId", w.user_id as "ownerId", u.name as "ownerName", m.role
    from wallet_members m
    join wallets w on w.id = m.wallet_id
    join neon_auth."user" u on u.id = w.user_id
    where m.user_id = ${actorId}::uuid
    order by w.name`);
  return Promise.all(
    found.map(async (f) => ({ wallet: await getWallet(f.ownerId, f.walletId), role: f.role, ownerName: f.ownerName })),
  );
}

export async function getSharedWallet(actorId: string, walletId: string): Promise<SharedWallet> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  const [owner] = await rows<{ name: string }>(sql`select name from neon_auth."user" where id = ${access.ownerId}::uuid`);
  return { wallet: await getWallet(access.ownerId, walletId), role: access.role, ownerName: owner?.name ?? "" };
}

/** The owner's categories (and system ones): records in a shared wallet use those. */
export async function sharedCategories(actorId: string, walletId: string): Promise<Category[]> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  return listCategories(access.ownerId);
}

export type SharedRecord = Transaction & { authorName: string };

/** Records of one shared wallet, newest first, with who wrote each one. */
export async function listSharedRecords(
  actorId: string,
  walletId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<{ items: SharedRecord[]; nextCursor: string | null }> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  const page = await listTransactions(access.ownerId, { walletId, cursor: opts.cursor, limit: opts.limit ?? 30 });
  const ids = [...new Set(page.items.map((r) => r.createdBy ?? access.ownerId))];
  const names = ids.length
    ? await rows<{ id: string; name: string }>(
        sql`select id, name from neon_auth."user" where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`,
      )
    : [];
  const byId = new Map(names.map((n) => [n.id, n.name]));
  return {
    items: page.items.map((r) => ({ ...r, authorName: byId.get(r.createdBy ?? access.ownerId) ?? "" })),
    nextCursor: page.nextCursor,
  };
}

/** One record of a shared wallet, for anyone who can see the wallet. */
export async function getSharedRecord(actorId: string, walletId: string, recordId: string): Promise<Transaction> {
  const access = await requireWalletAccess(actorId, walletId, "view");
  const record = await getTransaction(access.ownerId, recordId);
  if (record.walletId !== walletId) throw new ServiceError("not_found");
  return record;
}

/** A record written into a shared wallet. It goes into the owner's books, marked with its author. */
export async function addSharedRecord(actorId: string, walletId: string, input: unknown): Promise<Transaction> {
  const access = await requireWalletAccess(actorId, walletId, "add");
  const values = typeof input === "object" && input !== null ? input : {};
  return createTransaction(
    access.ownerId,
    { ...values, walletId },
    "web",
    access.role === "owner" ? undefined : actorId,
  );
}

/** The record, if it is in this wallet and the actor may change it ("can add": only their own). */
async function changeableRecord(actorId: string, walletId: string, recordId: string): Promise<{ ownerId: string }> {
  const access = await requireWalletAccess(actorId, walletId, "add");
  const record = await getTransaction(access.ownerId, recordId);
  if (record.walletId !== walletId) throw new ServiceError("not_found");
  if (access.role !== "owner" && record.createdBy !== actorId) throw new ServiceError("not_allowed");
  return { ownerId: access.ownerId };
}

export async function updateSharedRecord(actorId: string, walletId: string, recordId: string, input: unknown): Promise<Transaction> {
  const { ownerId } = await changeableRecord(actorId, walletId, recordId);
  const values = typeof input === "object" && input !== null ? input : {};
  // A record cannot be moved out of the shared wallet into another of the owner's wallets
  return updateTransaction(ownerId, recordId, { ...values, walletId });
}

export async function deleteSharedRecord(actorId: string, walletId: string, recordId: string): Promise<void> {
  const { ownerId } = await changeableRecord(actorId, walletId, recordId);
  await deleteTransaction(ownerId, recordId);
}

/** Account deletion: memberships and invitations of this user, and their name on records in others' books. */
export async function removeUserFromSharing(userId: string): Promise<void> {
  checkUserId(userId);
  await db().delete(walletMembers).where(eq(walletMembers.userId, userId));
  await db().delete(walletInvites).where(eq(walletInvites.userId, userId));
  await db().execute(sql`update transactions set created_by = null where created_by = ${userId}::uuid`);
}
