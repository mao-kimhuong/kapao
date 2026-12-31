import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, SYSTEM } from "../test/db";
import { deleteAllUserData } from "./account";
import { createCategory } from "./categories";
import { totals } from "./reports";
import { ensureUserSetup } from "./settings";
import {
  acceptInvite,
  addSharedRecord,
  cancelInvite,
  createInvite,
  deleteSharedRecord,
  getSharedRecord,
  getSharedWallet,
  leaveWallet,
  listInvites,
  listMembers,
  listSharedRecords,
  listSharedWithMe,
  previewInvite,
  removeMember,
  setMemberRole,
  sharedCategories,
  updateSharedRecord,
  walletAccess,
} from "./sharing";
import { deleteTransaction, getTransaction, listTransactions, updateTransaction } from "./transactions";
import { createWallet, getWallet, listWallets, setWalletArchived, type Wallet } from "./wallets";

const NOW = new Date("2026-12-31T05:00:00Z");
const DAY = "2026-12-31";

let newUser: () => Promise<string>;
let owner: string;
let editor: string;
let viewer: string;
let outsider: string;
let shared: Wallet;
let privateWallet: Wallet;

const record = (extra: Record<string, unknown> = {}) => ({
  type: "expense", amount: "10000", currency: "KHR", categoryId: SYSTEM.food, date: DAY, ...extra,
});

async function user() {
  const id = await newUser();
  await ensureUserSetup(id, "en");
  return id;
}

async function join(userId: string, role: "editor" | "viewer") {
  const { token } = await createInvite(owner, shared.id, role, NOW);
  await acceptInvite(userId, token, NOW);
}

beforeAll(async () => {
  ({ newUser } = await setupTestDb());
  owner = await user();
  editor = await user();
  viewer = await user();
  outsider = await user();
  shared = await createWallet(owner, { name: "Family", kind: "cash" });
  [privateWallet] = await listWallets(owner);
  await join(editor, "editor");
  await join(viewer, "viewer");
});

describe("walletAccess: the one permission check", () => {
  it("gives each person their role, and nothing to outsiders", async () => {
    expect((await walletAccess(owner, shared.id))?.role).toBe("owner");
    expect((await walletAccess(editor, shared.id))?.role).toBe("editor");
    expect((await walletAccess(viewer, shared.id))?.role).toBe("viewer");
    expect(await walletAccess(outsider, shared.id)).toBeNull();
    // Members get nothing on the owner's other wallets
    expect(await walletAccess(editor, privateWallet.id)).toBeNull();
    expect(await walletAccess(editor, "not-a-uuid")).toBeNull();
  });
});

describe("outsider", () => {
  it("cannot see, add, change or manage anything, and learns nothing", async () => {
    const r = await addSharedRecord(owner, shared.id, record());
    for (const call of [
      () => getSharedWallet(outsider, shared.id),
      () => listSharedRecords(outsider, shared.id),
      () => sharedCategories(outsider, shared.id),
      () => listMembers(outsider, shared.id),
      () => addSharedRecord(outsider, shared.id, record()),
      () => updateSharedRecord(outsider, shared.id, r.id, record()),
      () => deleteSharedRecord(outsider, shared.id, r.id),
      () => createInvite(outsider, shared.id, "editor", NOW),
      () => listInvites(outsider, shared.id, NOW),
      () => removeMember(outsider, shared.id, editor),
      () => leaveWallet(outsider, shared.id),
    ]) {
      await expect(call()).rejects.toThrow("not_found");
    }
    expect(await listSharedWithMe(outsider)).toEqual([]);
  });
});

describe("view only", () => {
  it("sees the wallet, balance, records and members", async () => {
    const view = await getSharedWallet(viewer, shared.id);
    expect(view).toMatchObject({ role: "viewer", ownerName: "Test", wallet: { id: shared.id, name: "Family" } });
    expect((await listSharedRecords(viewer, shared.id)).items.length).toBeGreaterThan(0);
    expect((await listMembers(viewer, shared.id)).map((m) => m.role)).toEqual(["owner", "editor", "viewer"]);
    expect((await listSharedWithMe(viewer)).map((s) => s.wallet.id)).toEqual([shared.id]);
  });

  it("cannot add, change, delete or manage", async () => {
    const r = await addSharedRecord(owner, shared.id, record());
    for (const call of [
      () => addSharedRecord(viewer, shared.id, record()),
      () => updateSharedRecord(viewer, shared.id, r.id, record({ amount: "1" })),
      () => deleteSharedRecord(viewer, shared.id, r.id),
      () => createInvite(viewer, shared.id, "viewer", NOW),
      () => listInvites(viewer, shared.id, NOW),
      () => setMemberRole(viewer, shared.id, editor, "viewer"),
      () => removeMember(viewer, shared.id, editor),
    ]) {
      await expect(call()).rejects.toThrow("not_allowed");
    }
    expect((await getTransaction(owner, r.id)).amount).toBe("10000.00");
  });
});

describe("can add", () => {
  it("adds records into the owner's books, marked with the author", async () => {
    const r = await addSharedRecord(editor, shared.id, record({ note: "rice" }));
    const stored = await getTransaction(owner, r.id);
    expect(stored).toMatchObject({ walletId: shared.id, createdBy: editor, note: "rice" });
    const list = await listSharedRecords(viewer, shared.id);
    expect(list.items.find((i) => i.id === r.id)?.authorName).toBe("Test");
    // It counts for the owner, not for the editor
    expect((await totals(editor, DAY, DAY)).count).toBe(0);
    expect((await totals(owner, DAY, DAY)).count).toBeGreaterThan(0);
  });

  it("cannot pick another wallet, even one of the owner's", async () => {
    const r = await addSharedRecord(editor, shared.id, record({ walletId: privateWallet.id }));
    expect((await getTransaction(owner, r.id)).walletId).toBe(shared.id);
    const moved = await updateSharedRecord(editor, shared.id, r.id, record({ walletId: privateWallet.id }));
    expect(moved.walletId).toBe(shared.id);
  });

  it("uses the owner's categories, never their own private ones", async () => {
    const ownerCat = await createCategory(owner, { name: "Owner groceries", type: "expense" });
    const editorCat = await createCategory(editor, { name: "Editor secret", type: "expense" });
    expect((await sharedCategories(editor, shared.id)).some((c) => c.id === ownerCat.id)).toBe(true);
    await expect(addSharedRecord(editor, shared.id, record({ categoryId: editorCat.id }))).rejects.toThrow(
      "category_not_found",
    );
    await expect(addSharedRecord(editor, shared.id, record({ categoryId: ownerCat.id }))).resolves.toBeTruthy();
  });

  it("changes and deletes only their own records", async () => {
    const mine = await addSharedRecord(editor, shared.id, record());
    const owners = await addSharedRecord(owner, shared.id, record());
    expect((await updateSharedRecord(editor, shared.id, mine.id, record({ amount: "20000" }))).amount).toBe("20000.00");
    await expect(updateSharedRecord(editor, shared.id, owners.id, record({ amount: "1" }))).rejects.toThrow("not_allowed");
    await expect(deleteSharedRecord(editor, shared.id, owners.id)).rejects.toThrow("not_allowed");
    await deleteSharedRecord(editor, shared.id, mine.id);
    await expect(getTransaction(owner, mine.id)).rejects.toThrow("not_found");
  });

  it("cannot reach a record through another wallet id", async () => {
    const elsewhere = await addSharedRecord(owner, privateWallet.id, record());
    await expect(getSharedRecord(editor, shared.id, elsewhere.id)).rejects.toThrow("not_found");
    await expect(getSharedRecord(outsider, shared.id, elsewhere.id)).rejects.toThrow("not_found");
    await expect(deleteSharedRecord(editor, shared.id, elsewhere.id)).rejects.toThrow("not_found");
    await expect(deleteSharedRecord(editor, privateWallet.id, elsewhere.id)).rejects.toThrow("not_found");
  });

  it("cannot manage members or invitations", async () => {
    await expect(createInvite(editor, shared.id, "editor", NOW)).rejects.toThrow("not_allowed");
    await expect(removeMember(editor, shared.id, viewer)).rejects.toThrow("not_allowed");
    await expect(setMemberRole(editor, shared.id, editor, "editor")).rejects.toThrow("not_allowed");
  });

  it("still cannot use the old per-user services on the owner's data", async () => {
    const r = await addSharedRecord(owner, shared.id, record());
    await expect(getTransaction(editor, r.id)).rejects.toThrow("not_found");
    await expect(updateTransaction(editor, r.id, record({ walletId: shared.id }))).rejects.toThrow();
    await expect(deleteTransaction(editor, r.id)).rejects.toThrow("not_found");
    await expect(getWallet(editor, shared.id)).rejects.toThrow("not_found");
    expect((await listTransactions(editor)).items).toEqual([]);
    expect((await listWallets(editor)).some((w) => w.id === shared.id)).toBe(false);
  });

  it("cannot add to an archived wallet, but can still see it", async () => {
    const w = await createWallet(owner, { name: "Trip", kind: "cash" });
    const { token } = await createInvite(owner, w.id, "editor", NOW);
    await acceptInvite(editor, token, NOW);
    await setWalletArchived(owner, w.id, true);
    await expect(addSharedRecord(editor, w.id, record())).rejects.toThrow("not_allowed");
    await expect(getSharedWallet(editor, w.id)).resolves.toBeTruthy();
  });
});

describe("owner", () => {
  it("changes anyone's record in the wallet and manages people", async () => {
    const byEditor = await addSharedRecord(editor, shared.id, record());
    expect((await updateSharedRecord(owner, shared.id, byEditor.id, record({ amount: "5000" }))).amount).toBe("5000.00");
    const temp = await user();
    await (async () => {
      const { token } = await createInvite(owner, shared.id, "viewer", NOW);
      await acceptInvite(temp, token, NOW);
    })();
    await setMemberRole(owner, shared.id, temp, "editor");
    expect((await walletAccess(temp, shared.id))?.role).toBe("editor");
    await expect(setMemberRole(owner, shared.id, temp, "owner")).rejects.toThrow("invalid");
    await removeMember(owner, shared.id, temp);
    expect(await walletAccess(temp, shared.id)).toBeNull();
    await expect(addSharedRecord(temp, shared.id, record())).rejects.toThrow("not_found");
    await expect(leaveWallet(owner, shared.id)).rejects.toThrow("not_allowed");
  });

  it("only the wallet's owner manages it: another owner's wallet stays closed", async () => {
    const otherOwnerWallet = await createWallet(outsider, { name: "Shop", kind: "bank" });
    await expect(createInvite(owner, otherOwnerWallet.id, "editor", NOW)).rejects.toThrow("not_found");
  });
});

describe("invitations", () => {
  it("work once, expire after 7 days and can be cancelled", async () => {
    const a = await user();
    const b = await user();
    const { token, expiresAt } = await createInvite(owner, shared.id, "viewer", NOW);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(7 * 86_400_000);
    expect(await previewInvite(token, NOW)).toMatchObject({ status: "ok", walletName: "Family", role: "viewer" });
    await acceptInvite(a, token, NOW);
    await expect(acceptInvite(b, token, NOW)).rejects.toThrow("invite_invalid");
    expect(await previewInvite(token, NOW)).toEqual({ status: "invalid" });

    const late = await createInvite(owner, shared.id, "viewer", NOW);
    const after = new Date(NOW.getTime() + 7 * 86_400_000 + 1000);
    await expect(acceptInvite(b, late.token, after)).rejects.toThrow("invite_invalid");

    const cancelled = await createInvite(owner, shared.id, "editor", NOW);
    const open = await listInvites(owner, shared.id, NOW);
    expect(open.length).toBeGreaterThanOrEqual(2);
    for (const i of open) await cancelInvite(owner, shared.id, i.id, NOW);
    await expect(acceptInvite(b, cancelled.token, NOW)).rejects.toThrow("invite_invalid");
    expect(await listInvites(owner, shared.id, NOW)).toEqual([]);
    await expect(acceptInvite(b, "x".repeat(32), NOW)).rejects.toThrow("invite_invalid");
    expect(await walletAccess(b, shared.id)).toBeNull();
  });

  it("the owner cannot join their own wallet; an invite to another wallet cannot be cancelled by it", async () => {
    const { token } = await createInvite(owner, shared.id, "editor", NOW);
    await expect(acceptInvite(owner, token, NOW)).rejects.toThrow("invite_own");
    const otherWallet = await createWallet(owner, { name: "Other", kind: "cash" });
    const [invite] = await listInvites(owner, shared.id, NOW);
    await expect(cancelInvite(owner, otherWallet.id, invite.id, NOW)).rejects.toThrow("not_found");
  });

  it("stores only a hash of the token", async () => {
    const { token } = await createInvite(owner, shared.id, "viewer", NOW);
    const { rows } = await import("../db");
    const { sql } = await import("drizzle-orm");
    const stored = await rows<{ token_hash: string }>(sql`select token_hash from wallet_invites`);
    expect(stored.some((r) => r.token_hash.includes(token))).toBe(false);
  });

  it("stops at 10 members", async () => {
    const w = await createWallet(owner, { name: "Club", kind: "cash" });
    for (let i = 0; i < 10; i++) {
      const { token } = await createInvite(owner, w.id, "viewer", NOW);
      await acceptInvite(await user(), token, NOW);
    }
    await expect(createInvite(owner, w.id, "viewer", NOW)).rejects.toThrow("members_full");
  });
});

describe("leaving and deleting accounts", () => {
  it("a member who leaves loses access; their records stay with the owner", async () => {
    const m = await user();
    const { token } = await createInvite(owner, shared.id, "editor", NOW);
    await acceptInvite(m, token, NOW);
    const r = await addSharedRecord(m, shared.id, record());
    await leaveWallet(m, shared.id);
    expect(await walletAccess(m, shared.id)).toBeNull();
    expect((await getTransaction(owner, r.id)).createdBy).toBe(m);
  });

  it("deleting a member's account removes their access and their name on records", async () => {
    const m = await user();
    const { token } = await createInvite(owner, shared.id, "editor", NOW);
    await acceptInvite(m, token, NOW);
    const r = await addSharedRecord(m, shared.id, record());
    await deleteAllUserData(m);
    expect(await walletAccess(m, shared.id)).toBeNull();
    expect((await getTransaction(owner, r.id)).createdBy).toBeNull();
  });

  it("deleting the owner's account removes the wallet for everyone", async () => {
    const o = await user();
    const m = await user();
    const w = await createWallet(o, { name: "Temp", kind: "cash" });
    const { token } = await createInvite(o, w.id, "editor", NOW);
    await acceptInvite(m, token, NOW);
    await addSharedRecord(m, w.id, record());
    await deleteAllUserData(o);
    expect(await walletAccess(m, w.id)).toBeNull();
    expect(await listSharedWithMe(m)).toEqual([]);
  });
});
