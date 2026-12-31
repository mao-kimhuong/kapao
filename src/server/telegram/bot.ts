import type { InlineKeyboardMarkup, Update } from "grammy/types";
import { createTranslator } from "next-intl";
import { categoryName } from "@/components/category-icon";
import { formatLongDate, formatPeriod, periodOf, todayIn, type PeriodKind } from "@/lib/dates";
import { convert, formatMoney, formatTotal, otherCurrency, percentOf, subtract, toInputAmount, type Currency } from "@/lib/money";
import { matchCategory, parseMessage } from "@/lib/telegram/parse";
import en from "@/messages/en.json";
import km from "@/messages/km.json";
import { draftFromImage, draftFromText, draftFromVoice, monthSummary, type AiDraft } from "../services/ai";
import { aiEnabled, setAiConsent } from "../services/ai-usage";
import { budgetAlertFor } from "../services/budgets";
import { listCategories } from "../services/categories";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, MAX_TEXT_LENGTH } from "../services/ai";
import { ServiceError } from "../services/errors";
import { getReport } from "../services/reports";
import { getSettings, type Locale } from "../services/settings";
import {
  createDraft,
  getLinkByTelegramUser,
  lastTelegramRecordId,
  linkTelegram,
  setBotLocale,
  takeDraft,
  type TelegramLink,
} from "../services/telegram";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  updateTransaction,
  type Transaction,
} from "../services/transactions";
import { listWallets } from "../services/wallets";

type Markup = { reply_markup?: InlineKeyboardMarkup };

/** The Telegram calls the bot needs. grammY's `Api` provides them; tests pass a fake. */
export interface BotApi {
  sendMessage(chatId: number, text: string, other?: Markup): Promise<unknown>;
  editMessageText(chatId: number, messageId: number, text: string, other?: Markup): Promise<unknown>;
  answerCallbackQuery(id: string, other?: { text?: string }): Promise<unknown>;
  /** Downloads a photo or voice note into memory (never stored). */
  downloadFile(fileId: string): Promise<Uint8Array>;
}

function translator(locale: Locale) {
  return createTranslator({ locale, messages: locale === "km" ? km : en, namespace: "telegram" });
}
type T = ReturnType<typeof translator>;

// Callback data is limited to 64 bytes, so uuids travel as 22-character base64url.
export function shortId(uuid: string): string {
  return Buffer.from(uuid.replace(/-/g, ""), "hex").toString("base64url");
}

export function longId(short: string): string | null {
  if (!/^[A-Za-z0-9_-]{22}$/.test(short)) return null;
  const hex = Buffer.from(short, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function recordText(t: T, locale: Locale, record: Transaction, today: string, headline: "saved" | "undone" = "saved"): string {
  const category = categoryName(locale, { nameEn: record.categoryNameEn, nameKm: record.categoryNameKm });
  const income = record.type === "income";
  const amount = formatMoney(record.amount, record.currency, { sign: income ? "plus" : "minus" });
  const other = otherCurrency(record.currency);
  const lines = [
    t(headline, { category, amount }),
    t("converted", { amount: formatMoney(convert(record.amount, record.currency, other, record.khrPerUsd), other, { converted: true }) }),
  ];
  if (record.note) lines.push(t("note", { note: record.note }));
  if (record.date !== today) lines.push(t("date", { date: formatLongDate(locale, record.date) }));
  return lines.join("\n");
}

/** The saved record, plus a budget warning when its category is at 80% or more. */
async function savedText(t: T, locale: Locale, userId: string, record: Transaction, today: string): Promise<string> {
  const text = recordText(t, locale, record, today);
  if (record.type !== "expense") return text;
  const budget = await budgetAlertFor(userId, record.categoryId, record.date);
  if (!budget) return text;
  const values = {
    category: categoryName(locale, budget),
    spent: formatMoney(budget.spent, budget.currency, { converted: true }),
    limit: formatMoney(budget.amount, budget.currency),
  };
  return `${text}\n\n${
    budget.status === "over"
      ? t("budgetOver", { ...values, amount: formatMoney(subtract(budget.spent, budget.amount), budget.currency) })
      : t("budgetNear", { ...values, pct: percentOf(budget.spent, budget.amount) })
  }`;
}

function recordButtons(t: T, recordId: string): InlineKeyboardMarkup {
  const id = shortId(recordId);
  return {
    inline_keyboard: [[
      { text: t("undo"), callback_data: `u:${id}` },
      { text: t("changeCategory"), callback_data: `c:${id}` },
    ]],
  };
}

/** Saves a parsed record for the linked user, with today's rate and their first wallet. */
async function saveRecord(
  userId: string,
  record: { type: "income" | "expense"; amount: string; currency: Currency; words: string; date: string },
  clientId: string,
): Promise<Transaction> {
  const [categories, wallets] = await Promise.all([
    listCategories(userId, { type: record.type }),
    listWallets(userId),
  ]);
  const { categoryId, note } = matchCategory(record.words, record.type, categories);
  return createTransaction(
    userId,
    {
      type: record.type,
      amount: record.amount,
      currency: record.currency,
      walletId: wallets[0].id,
      categoryId,
      note: note ?? undefined,
      date: record.date,
      clientId,
    },
    "telegram",
  );
}

/** "/today", "/month", "/year": totals from the same SQL reports as the app. */
export async function reportText(userId: string, locale: Locale, kind: PeriodKind, now: Date, title?: "summary"): Promise<string> {
  const t = translator(locale);
  const settings = await getSettings(userId);
  const today = todayIn(settings.timezone, now);
  const period = periodOf(kind, today);
  const report = await getReport(userId, kind, period);
  const main = settings.mainCurrency;
  const total = (usd: string, khr: string, sign?: "plus" | "minus") => formatTotal({ usd, khr }, main, sign);
  const heading =
    title === "summary"
      ? t("summary", { date: formatLongDate(locale, today) })
      : kind === "day"
        ? t("today", { date: formatLongDate(locale, today) })
        : formatPeriod(locale, kind, period);
  if (report.totals.count === 0) return `${heading}\n${t("noRecords")}`;
  const lines = [
    heading,
    `${t("income")}: ${total(report.totals.incomeUsd, report.totals.incomeKhr, "plus")}`,
    `${t("spent")}: ${total(report.totals.expenseUsd, report.totals.expenseKhr, "minus")}`,
    `${t("left")}: ${total(report.totals.netUsd, report.totals.netKhr)} (${formatTotal({ usd: report.totals.netUsd, khr: report.totals.netKhr }, otherCurrency(main))})`,
  ];
  if (report.byCategory.length > 0) {
    lines.push("", t("topSpending"));
    for (const c of report.byCategory.slice(0, 3)) lines.push(`${categoryName(locale, c)}: ${total(c.usd, c.khr)}`);
  }
  return lines.join("\n");
}

function guessLocale(languageCode: string | undefined): Locale {
  return languageCode?.startsWith("en") ? "en" : "km";
}

// AI drafts (stage 4). Photos, voice notes and sentences the parser cannot read.

const AI_ERRORS: Record<string, "aiOff" | "aiLimit" | "aiFailed" | "aiUnreadable"> = {
  ai_off: "aiOff",
  ai_limit: "aiLimit",
  ai_failed: "aiFailed",
  ai_unreadable: "aiUnreadable",
  invalid: "aiUnreadable",
};

/** "Draft: Food −៛12,300" with the converted amount and note, before it is saved. */
async function draftText(t: T, locale: Locale, userId: string, d: AiDraft, today: string): Promise<string> {
  const categories = await listCategories(userId, { includeArchived: true });
  const c = categories.find((x) => x.id === d.categoryId);
  const amount = formatMoney(d.amount, d.currency, { sign: d.type === "income" ? "plus" : "minus" });
  const other = otherCurrency(d.currency);
  const settings = await getSettings(userId);
  const lines = [
    t("aiDraft", { category: c ? categoryName(locale, c) : "", amount }),
    t("converted", { amount: formatMoney(convert(d.amount, d.currency, other, settings.khrPerUsd), other, { converted: true }) }),
  ];
  if (d.note) lines.push(t("note", { note: d.note }));
  if (d.date !== today) lines.push(t("date", { date: formatLongDate(locale, d.date) }));
  return lines.join("\n");
}

/**
 * Runs an AI draft for a linked user: asks for consent first, then shows the
 * draft with Save / Cancel. Nothing is saved until the user taps Save.
 */
async function aiDraft(
  api: BotApi,
  link: TelegramLink,
  chatId: number,
  now: Date,
  make: () => Promise<AiDraft>,
): Promise<void> {
  const t = translator(link.locale);
  if (!aiEnabled()) {
    await api.sendMessage(chatId, t("aiOff"));
    return;
  }
  const settings = await getSettings(link.userId);
  if (!settings.aiConsent) {
    await api.sendMessage(chatId, t("aiNotice"), {
      reply_markup: { inline_keyboard: [[{ text: t("aiAgree"), callback_data: "ai:ok" }]] },
    });
    return;
  }
  let draft: AiDraft;
  try {
    draft = await make();
  } catch (error) {
    if (error instanceof ServiceError && AI_ERRORS[error.code]) {
      await api.sendMessage(chatId, t(AI_ERRORS[error.code]));
      return;
    }
    throw error;
  }
  const draftId = await createDraft(
    link.userId,
    { ...draft, words: "", currency: draft.currency, categoryId: draft.categoryId, note: draft.note },
    now,
  );
  const d = shortId(draftId);
  await api.sendMessage(chatId, await draftText(t, link.locale, link.userId, draft, todayIn(settings.timezone, now)), {
    reply_markup: {
      inline_keyboard: [[
        { text: t("aiSave"), callback_data: `a:${d}` },
        { text: t("aiCancel"), callback_data: `x:${d}` },
      ]],
    },
  });
}

/** Photos and voice notes from a linked user become AI drafts. */
async function handleMedia(api: BotApi, update: Update, now: Date): Promise<boolean> {
  const message = update.message!;
  const from = message.from!;
  const photo = message.photo?.filter((p) => (p.file_size ?? 0) <= MAX_IMAGE_BYTES).at(-1);
  const voice = message.voice ?? message.audio;
  if (!photo && !voice) return false;
  const link = await getLinkByTelegramUser(from.id);
  if (!link) {
    await api.sendMessage(message.chat.id, translator(guessLocale(from.language_code))("notLinked"));
    return true;
  }
  await aiDraft(api, link, message.chat.id, now, async () => {
    if (photo) {
      const data = await api.downloadFile(photo.file_id);
      return draftFromImage(link.userId, { mediaType: "image/jpeg", data }, now);
    }
    if ((voice!.file_size ?? 0) > MAX_AUDIO_BYTES) throw new ServiceError("invalid", "audio");
    const data = await api.downloadFile(voice!.file_id);
    const mediaType = voice!.mime_type ?? "audio/ogg";
    return draftFromVoice(link.userId, { mediaType, data, filename: mediaType.includes("mpeg") ? "voice.mp3" : "voice.ogg" }, now);
  });
  return true;
}

async function handleText(api: BotApi, update: Update, now: Date): Promise<void> {
  const message = update.message!;
  const chatId = message.chat.id;
  const from = message.from!;
  const text = message.text!.trim();

  // /start <code> connects the account; it is the only thing an unlinked user can do
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/.exec(text);
  if (start?.[1]) {
    const result = await linkTelegram({ code: start[1], telegramUserId: from.id, chatId }, now);
    const t = translator(result.ok ? result.locale : guessLocale(from.language_code));
    await api.sendMessage(chatId, result.ok ? `${t("linked")}\n\n${t("help")}` : t("linkFailed"));
    return;
  }

  const link = await getLinkByTelegramUser(from.id);
  if (!link) {
    await api.sendMessage(chatId, translator(guessLocale(from.language_code))("notLinked"));
    return;
  }
  const t = translator(link.locale);
  const command = /^\/(\w+)(?:@\w+)?/.exec(text)?.[1]?.toLowerCase();

  if (command) {
    if (command === "today" || command === "month" || command === "year") {
      const kind = command === "today" ? "day" : command;
      await api.sendMessage(chatId, await reportText(link.userId, link.locale, kind, now));
    } else if (command === "undo") {
      const id = await lastTelegramRecordId(link.userId);
      if (!id) {
        await api.sendMessage(chatId, t("nothingToUndo"));
        return;
      }
      const record = await getTransaction(link.userId, id);
      await deleteTransaction(link.userId, id);
      const settings = await getSettings(link.userId);
      await api.sendMessage(chatId, recordText(t, link.locale, record, todayIn(settings.timezone, now), "undone"));
    } else if (command === "summary") {
      const settings = await getSettings(link.userId);
      const month = todayIn(settings.timezone, now).slice(0, 7);
      if (!aiEnabled()) {
        await api.sendMessage(chatId, await reportText(link.userId, link.locale, "month", now));
        return;
      }
      await aiDraftFreeSummary(api, link, chatId, month, now);
    } else if (command === "language") {
      const next: Locale = link.locale === "km" ? "en" : "km";
      await setBotLocale(link.userId, next);
      const t2 = translator(next);
      await api.sendMessage(chatId, `${t2("language")}\n\n${t2("help")}`);
    } else {
      await api.sendMessage(chatId, t("help"));
    }
    return;
  }

  const parsed = parseMessage(text);
  if (parsed.kind === "none") {
    // A sentence the simple parser cannot read: let the AI helper try, when it is on
    if (aiEnabled() && /\p{L}/u.test(text) && text.length >= 4) {
      await aiDraft(api, link, chatId, now, () => draftFromText(link.userId, text.slice(0, MAX_TEXT_LENGTH), now));
      return;
    }
    await api.sendMessage(chatId, t("notUnderstood"));
    return;
  }
  if (parsed.kind === "invalid") {
    await api.sendMessage(chatId, t("invalidAmount"));
    return;
  }

  const settings = await getSettings(link.userId);
  // The day the message was written, in the user's time zone
  const date = todayIn(settings.timezone, new Date(message.date * 1000));
  if (!parsed.currency) {
    const draftId = await createDraft(link.userId, { type: parsed.type, amount: parsed.amount, words: parsed.words, date }, now);
    const d = shortId(draftId);
    await api.sendMessage(chatId, t("askCurrency", { amount: parsed.amount }), {
      reply_markup: {
        inline_keyboard: [[
          { text: t("riel"), callback_data: `k:${d}:KHR` },
          { text: t("dollar"), callback_data: `k:${d}:USD` },
        ]],
      },
    });
    return;
  }

  const record = await saveRecord(link.userId, { ...parsed, currency: parsed.currency, date }, `telegram:${update.update_id}`);
  await api.sendMessage(chatId, await savedText(t, link.locale, link.userId, record, todayIn(settings.timezone, now)), {
    reply_markup: recordButtons(t, record.id),
  });
}

async function handleCallback(api: BotApi, update: Update, now: Date): Promise<void> {
  const query = update.callback_query!;
  const link: TelegramLink | null = await getLinkByTelegramUser(query.from.id);
  if (!link) {
    await api.answerCallbackQuery(query.id, { text: translator(guessLocale(query.from.language_code))("notLinked") });
    return;
  }
  const t = translator(link.locale);
  const chatId = query.message?.chat.id;
  const messageId = query.message?.message_id;
  const [action, first, second] = (query.data ?? "").split(":");
  const settings = await getSettings(link.userId);
  const today = todayIn(settings.timezone, now);
  const edit = async (text: string, markup?: InlineKeyboardMarkup) => {
    if (chatId !== undefined && messageId !== undefined) {
      await api.editMessageText(chatId, messageId, text, markup ? { reply_markup: markup } : undefined);
    }
  };

  // Every id below is looked up with the linked user's id, so another
  // user's record can never be touched even with crafted callback data.
  try {
    if (action === "ai" && first === "ok") {
      await setAiConsent(link.userId, true);
      await api.answerCallbackQuery(query.id);
      await edit(t("aiAgreed"));
      return;
    }

    if (action === "a" || action === "x") {
      const draftId = longId(first);
      const draft = draftId ? await takeDraft(link.userId, draftId, now) : null;
      if (!draft || !draft.currency || !draft.categoryId) {
        await api.answerCallbackQuery(query.id, { text: t("draftExpired") });
        await edit(t("draftExpired"));
        return;
      }
      await api.answerCallbackQuery(query.id);
      if (action === "x") {
        await edit(t("aiCancelled"));
        return;
      }
      const [wallet] = await listWallets(link.userId);
      const record = await createTransaction(
        link.userId,
        {
          type: draft.type,
          amount: draft.amount,
          currency: draft.currency,
          walletId: wallet.id,
          categoryId: draft.categoryId,
          note: draft.note ?? undefined,
          date: draft.date,
          clientId: `telegram:ai:${draftId}`,
        },
        "ai",
      );
      await edit(await savedText(t, link.locale, link.userId, record, today), recordButtons(t, record.id));
      return;
    }

    if (action === "k") {
      const draftId = longId(first);
      const currency = second === "USD" || second === "KHR" ? second : null;
      const draft = draftId && currency ? await takeDraft(link.userId, draftId, now) : null;
      if (!draft || !currency) {
        await api.answerCallbackQuery(query.id, { text: t("draftExpired") });
        await edit(t("draftExpired"));
        return;
      }
      const record = await saveRecord(link.userId, { ...draft, currency }, `telegram:draft:${draftId}`);
      await api.answerCallbackQuery(query.id);
      await edit(await savedText(t, link.locale, link.userId, record, today), recordButtons(t, record.id));
      return;
    }

    const recordId = longId(first);
    if (!recordId) {
      await api.answerCallbackQuery(query.id);
      return;
    }

    if (action === "u") {
      const record = await getTransaction(link.userId, recordId);
      await deleteTransaction(link.userId, recordId);
      await api.answerCallbackQuery(query.id);
      await edit(recordText(t, link.locale, record, today, "undone"));
    } else if (action === "c") {
      const record = await getTransaction(link.userId, recordId);
      const categories = await listCategories(link.userId, { type: record.type });
      const buttons = categories.map((c) => ({
        text: categoryName(link.locale, c),
        callback_data: `s:${shortId(record.id)}:${shortId(c.id)}`,
      }));
      const rows = [];
      for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
      await api.answerCallbackQuery(query.id);
      await edit(`${recordText(t, link.locale, record, today)}\n\n${t("chooseCategory")}`, { inline_keyboard: rows });
    } else if (action === "s") {
      const categoryId = longId(second);
      const record = await getTransaction(link.userId, recordId);
      const updated = await updateTransaction(link.userId, recordId, {
        type: record.type,
        amount: toInputAmount(record.amount, record.currency),
        currency: record.currency,
        walletId: record.walletId,
        categoryId,
        note: record.note ?? undefined,
        date: record.date,
      });
      await api.answerCallbackQuery(query.id);
      await edit(await savedText(t, link.locale, link.userId, updated, today), recordButtons(t, updated.id));
    } else {
      await api.answerCallbackQuery(query.id);
    }
  } catch (error) {
    if (error instanceof ServiceError) {
      await api.answerCallbackQuery(query.id, { text: t("notFound") });
      return;
    }
    throw error;
  }
}

/** /summary: the AI month summary (numbers from SQL), in the bot's language. */
async function aiDraftFreeSummary(api: BotApi, link: TelegramLink, chatId: number, month: string, now: Date): Promise<void> {
  const t = translator(link.locale);
  const settings = await getSettings(link.userId);
  if (!settings.aiConsent) {
    await api.sendMessage(chatId, t("aiNotice"), {
      reply_markup: { inline_keyboard: [[{ text: t("aiAgree"), callback_data: "ai:ok" }]] },
    });
    return;
  }
  try {
    const summary = await monthSummary(link.userId, month, link.locale, now);
    await api.sendMessage(chatId, summary ? summary.text : t("summaryNone"));
  } catch (error) {
    if (error instanceof ServiceError && AI_ERRORS[error.code]) {
      await api.sendMessage(chatId, t(AI_ERRORS[error.code]));
      return;
    }
    throw error;
  }
}

/** Handles one Telegram update. Private chats only. */
export async function handleUpdate(api: BotApi, update: Update, now = new Date()): Promise<void> {
  const chat = update.message?.chat ?? update.callback_query?.message?.chat;
  if (chat && chat.type !== "private") {
    if (update.message) await api.sendMessage(chat.id, translator("km")("privateOnly") + "\n" + translator("en")("privateOnly"));
    return;
  }
  if (update.message?.text && update.message.from) return handleText(api, update, now);
  if (update.callback_query) return handleCallback(api, update, now);
  if (update.message?.from && (await handleMedia(api, update, now))) return;
  if (update.message?.from) {
    // Photos, stickers and other messages: show how to write a record
    const link = await getLinkByTelegramUser(update.message.from.id);
    await api.sendMessage(update.message.chat.id, translator(link?.locale ?? guessLocale(update.message.from.language_code))(link ? "help" : "notLinked"));
  }
}
