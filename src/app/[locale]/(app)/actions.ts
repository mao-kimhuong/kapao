"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { THEME_COOKIE } from "@/lib/theme";
import { hit, LIMITS } from "@/server/services/rate-limit";
import { getAuth, requireUser } from "@/server/auth";
import { deleteAuthUser } from "@/server/neon-admin";
import { deleteAllUserData } from "@/server/services/account";
import { draftFromImage, draftFromText, draftFromVoice, monthSummary, type AiDraft } from "@/server/services/ai";
import { setAiConsent } from "@/server/services/ai-usage";
import { copyBudgets, removeBudget, setBudget } from "@/server/services/budgets";
import { addDebtPayment, createDebt, deleteDebt, deleteDebtPayment, updateDebt } from "@/server/services/debts";
import { addGoalDeposit, createGoal, deleteGoal, deleteGoalDeposit, updateGoal } from "@/server/services/goals";
import { createRecurring, deleteRecurring, setRecurringPaused, updateRecurring } from "@/server/services/recurring";
import {
  createCategory,
  removeCategory,
  setCategoryArchived,
  updateCategory,
} from "@/server/services/categories";
import { ServiceError, type ServiceErrorCode } from "@/server/services/errors";
import { updateSettings } from "@/server/services/settings";
import {
  acceptInvite,
  addSharedRecord,
  cancelInvite,
  createInvite,
  deleteSharedRecord,
  leaveWallet,
  removeMember,
  setMemberRole,
  updateSharedRecord,
} from "@/server/services/sharing";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  restoreTransaction,
  updateTransaction,
  type Transaction,
  type TransactionFilters,
} from "@/server/services/transactions";
import { createLinkCode, setSummaryOn, unlinkTelegram } from "@/server/services/telegram";
import { createTransfer, deleteTransfer, restoreTransfer } from "@/server/services/transfers";
import { telegramConfigured } from "@/server/telegram/api";
import { createWallet, removeWallet, setWalletArchived, updateWallet } from "@/server/services/wallets";
import { reportError } from "@/server/report-error";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: ServiceErrorCode | "generic" };

/**
 * Runs a service with the user id from the server session (never from the
 * request), and turns failures into an error code the UI can translate.
 */
async function run<T>(fn: (userId: string) => Promise<T>, refresh = true): Promise<ActionResult<T>> {
  const user = await requireUser();
  // Changes are limited per user (reads are not)
  if (refresh && !(await hit(LIMITS.writes, user.id)).ok) return { ok: false, error: "rate_limited" };
  try {
    const data = await fn(user.id);
    if (refresh) revalidatePath("/[locale]", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ServiceError) return { ok: false, error: error.code };
    // Log only the kind of error: never amounts, notes or other user data
    reportError(error, { where: "server-action" });
    return { ok: false, error: "generic" };
  }
}

export async function saveTransaction(input: unknown, id?: string) {
  return run(async (userId) => {
    const t = id ? await updateTransaction(userId, id, input) : await createTransaction(userId, input);
    return { id: t.id };
  });
}

export async function removeTransaction(id: string) {
  return run((userId) => deleteTransaction(userId, id));
}

export async function undoRemoveTransaction(id: string) {
  return run(async (userId) => {
    await restoreTransaction(userId, id);
    return null;
  });
}

export async function loadTransactions(filters: TransactionFilters) {
  return run<{ items: Transaction[]; nextCursor: string | null }>(
    (userId) => listTransactions(userId, filters),
    false,
  );
}

export async function saveWallet(input: unknown, id?: string) {
  return run(async (userId) => {
    const w = id ? await updateWallet(userId, id, input) : await createWallet(userId, input);
    return { id: w.id };
  });
}

export async function archiveWallet(id: string, archived: boolean) {
  return run(async (userId) => {
    await setWalletArchived(userId, id, archived);
    return null;
  });
}

export async function removeWalletAction(id: string) {
  return run((userId) => removeWallet(userId, id));
}

export async function saveTransfer(input: unknown) {
  return run(async (userId) => {
    const t = await createTransfer(userId, input);
    return { id: t.id };
  });
}

export async function removeTransfer(id: string) {
  return run((userId) => deleteTransfer(userId, id));
}

export async function undoRemoveTransfer(id: string) {
  return run(async (userId) => {
    await restoreTransfer(userId, id);
    return null;
  });
}

export async function saveSettings(input: Record<string, unknown>) {
  const result = await run(async (userId) => {
    const settings = await updateSettings(userId, input);
    return settings;
  });
  if (result.ok && "theme" in input) {
    (await cookies()).set(THEME_COOKIE, result.data.theme, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return result;
}

export async function saveCategory(input: Record<string, unknown>, id?: string) {
  return run(async (userId) => {
    const c = id ? await updateCategory(userId, id, input) : await createCategory(userId, input);
    return { id: c.id };
  });
}

export async function archiveCategory(id: string, archived: boolean) {
  return run(async (userId) => {
    await setCategoryArchived(userId, id, archived);
    return null;
  });
}

export async function removeCategoryAction(id: string) {
  return run((userId) => removeCategory(userId, id));
}

/**
 * Deletes everything: all Kapao data, the session, then the login itself
 * (Neon API). Without the Neon admin keys the login stays and the user is
 * told an admin will remove it.
 */
export async function deleteAccount(confirm: string) {
  if (confirm !== "DELETE") return { ok: false, error: "invalid" } as const;
  const user = await requireUser();
  const result = await run((userId) => deleteAllUserData(userId), false);
  if (!result.ok) return result;
  await getAuth().signOut();
  (await cookies()).delete(THEME_COOKIE);
  try {
    const login = await deleteAuthUser(user.id);
    return { ok: true, data: { login } } as const;
  } catch (error) {
    reportError(error, { where: "delete-login" });
    return { ok: true, data: { login: "failed" as const } } as const;
  }
}

/** A one-time link that opens the bot with a fresh code (valid 10 minutes). */
export async function connectTelegram() {
  return run(async (userId) => {
    if (!telegramConfigured()) throw new ServiceError("invalid");
    const { code } = await createLinkCode(userId);
    return { url: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${code}` };
  }, false);
}

export async function disconnectTelegram() {
  return run((userId) => unlinkTelegram(userId));
}

export async function setTelegramSummary(on: boolean) {
  return run((userId) => setSummaryOn(userId, on === true));
}

export async function saveBudget(input: Record<string, unknown>) {
  return run((userId) => setBudget(userId, input));
}

export async function removeBudgetAction(id: string) {
  return run((userId) => removeBudget(userId, id));
}

export async function copyBudgetsAction(fromMonth: string, toMonth: string) {
  return run((userId) => copyBudgets(userId, fromMonth, toMonth));
}

export async function saveRecurring(input: Record<string, unknown>, id?: string) {
  return run(async (userId) => {
    const rule = id ? await updateRecurring(userId, id, input) : await createRecurring(userId, input);
    return { id: rule.id };
  });
}

export async function pauseRecurring(id: string, paused: boolean) {
  return run((userId) => setRecurringPaused(userId, id, paused === true));
}

export async function deleteRecurringAction(id: string) {
  return run((userId) => deleteRecurring(userId, id));
}

export async function saveGoal(input: Record<string, unknown>, id?: string) {
  return run(async (userId) => {
    const goal = id ? await updateGoal(userId, id, input) : await createGoal(userId, input);
    return { id: goal.id };
  });
}

export async function deleteGoalAction(id: string) {
  return run((userId) => deleteGoal(userId, id));
}

export async function addGoalDepositAction(goalId: string, input: Record<string, unknown>) {
  return run(async (userId) => {
    await addGoalDeposit(userId, goalId, input);
    return null;
  });
}

export async function deleteGoalDepositAction(id: string) {
  return run((userId) => deleteGoalDeposit(userId, id));
}

export async function saveDebt(input: Record<string, unknown>, id?: string) {
  return run(async (userId) => {
    const debt = id ? await updateDebt(userId, id, input) : await createDebt(userId, input);
    return { id: debt.id };
  });
}

export async function deleteDebtAction(id: string) {
  return run((userId) => deleteDebt(userId, id));
}

export async function addDebtPaymentAction(debtId: string, input: Record<string, unknown>) {
  return run(async (userId) => {
    await addDebtPayment(userId, debtId, input);
    return null;
  });
}

export async function deleteDebtPaymentAction(id: string) {
  return run((userId) => deleteDebtPayment(userId, id));
}

export async function aiConsentAction(consent: boolean) {
  return run((userId) => setAiConsent(userId, consent === true));
}

export async function aiDraftFromText(text: string) {
  return run<AiDraft>((userId) => draftFromText(userId, String(text)), false);
}

/** A receipt photo or a voice note, read in memory and never stored. */
export async function aiDraftFromFile(form: FormData) {
  return run<AiDraft>(async (userId) => {
    const file = form.get("file");
    const kind = form.get("kind");
    if (!(file instanceof File)) throw new ServiceError("invalid", "file");
    const data = new Uint8Array(await file.arrayBuffer());
    if (kind === "voice") return draftFromVoice(userId, { data, mediaType: file.type, filename: file.name || "voice.webm" });
    return draftFromImage(userId, { data, mediaType: file.type });
  }, false);
}

export async function aiMonthSummary(month: string, locale: string) {
  return run((userId) => monthSummary(userId, String(month), locale === "en" ? "en" : "km"), false);
}

// Shared wallets (stage 5). Every action goes through the sharing service's permission check.

export async function createInviteAction(walletId: string, role: string) {
  return run(async (userId) => {
    const { token } = await createInvite(userId, String(walletId), role);
    return { token };
  });
}

export async function cancelInviteAction(walletId: string, inviteId: string) {
  return run((userId) => cancelInvite(userId, String(walletId), String(inviteId)));
}

export async function setMemberRoleAction(walletId: string, memberId: string, role: string) {
  return run((userId) => setMemberRole(userId, String(walletId), String(memberId), role));
}

export async function removeMemberAction(walletId: string, memberId: string) {
  return run((userId) => removeMember(userId, String(walletId), String(memberId)));
}

export async function leaveWalletAction(walletId: string) {
  return run((userId) => leaveWallet(userId, String(walletId)));
}

export async function acceptInviteAction(token: string) {
  return run((userId) => acceptInvite(userId, String(token)));
}

export async function saveSharedRecord(walletId: string, input: unknown, id?: string) {
  return run(async (userId) => {
    const t = id
      ? await updateSharedRecord(userId, String(walletId), String(id), input)
      : await addSharedRecord(userId, String(walletId), input);
    return { id: t.id };
  });
}

export async function deleteSharedRecordAction(walletId: string, id: string) {
  return run((userId) => deleteSharedRecord(userId, String(walletId), String(id)));
}
