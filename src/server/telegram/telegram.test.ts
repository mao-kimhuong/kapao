import type { Update } from "grammy/types";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, SYSTEM } from "../test/db";
import { deleteAllUserData } from "../services/account";
import { setBudget } from "../services/budgets";
import { setAiConsent } from "../services/ai-usage";
import { setAiProviderForTests, type RawDraft } from "../ai/provider";
import { ensureUserSetup, updateSettings } from "../services/settings";
import {
  createLinkCode,
  getLinkByTelegramUser,
  getLinkForUser,
  linkTelegram,
  setSummaryOn,
  unlinkTelegram,
} from "../services/telegram";
import { createTransaction, getTransaction, listTransactions } from "../services/transactions";
import { listWallets } from "../services/wallets";
import { longId, shortId, type BotApi } from "./bot";
import { handleCronRequest, handleWebhookRequest, sendDailySummaries } from "./webhook";

const SECRET = "test-webhook-secret-123";
const NOW = new Date("2026-12-31T05:00:00Z"); // 12:00 in Phnom Penh

type Sent = { method: string; chatId?: number; text?: string; markup?: unknown; callbackText?: string };

class FakeApi implements BotApi {
  sent: Sent[] = [];
  async sendMessage(chatId: number, text: string, other?: { reply_markup?: unknown }) {
    this.sent.push({ method: "sendMessage", chatId, text, markup: other?.reply_markup });
    return {};
  }
  async editMessageText(chatId: number, _messageId: number, text: string, other?: { reply_markup?: unknown }) {
    this.sent.push({ method: "editMessageText", chatId, text, markup: other?.reply_markup });
    return {};
  }
  downloads: string[] = [];
  async downloadFile(fileId: string) {
    this.downloads.push(fileId);
    return new Uint8Array([1, 2, 3]);
  }
  async answerCallbackQuery(_id: string, other?: { text?: string }) {
    this.sent.push({ method: "answerCallbackQuery", callbackText: other?.text });
    return {};
  }
  last() {
    return this.sent.filter((s) => s.method !== "answerCallbackQuery").at(-1)!;
  }
  buttons(): string[] {
    const markup = this.last().markup as { inline_keyboard: { callback_data: string }[][] } | undefined;
    return markup?.inline_keyboard.flat().map((b) => b.callback_data) ?? [];
  }
}

let nextUpdateId = 1000;
let newUser: () => Promise<string>;

function messageUpdate(
  fromId: number,
  text: string,
  opts: { chatType?: "private" | "group"; date?: Date; updateId?: number } = {},
): Update {
  const date = Math.floor((opts.date ?? NOW).getTime() / 1000);
  return {
    update_id: opts.updateId ?? nextUpdateId++,
    message: {
      message_id: 1,
      date,
      text,
      from: { id: fromId, is_bot: false, first_name: "T", language_code: "en" },
      chat: opts.chatType === "group" ? { id: -5, type: "group", title: "g" } : { id: fromId, type: "private", first_name: "T" },
    },
  } as Update;
}

function callbackUpdate(fromId: number, data: string): Update {
  return {
    update_id: nextUpdateId++,
    callback_query: {
      id: "cb",
      from: { id: fromId, is_bot: false, first_name: "T", language_code: "en" },
      chat_instance: "x",
      data,
      message: { message_id: 2, date: 0, chat: { id: fromId, type: "private", first_name: "T" } },
    },
  } as Update;
}

function post(update: Update, secret: string | null = SECRET): Request {
  return new Request("http://localhost/api/telegram/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}) },
    body: JSON.stringify(update),
  });
}

async function send(api: FakeApi, update: Update, now = NOW) {
  return handleWebhookRequest(post(update), { secret: SECRET, api, now });
}

/** A Kapao user connected to Telegram account `telegramId`. */
async function linkedUser(telegramId: number) {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  const { code } = await createLinkCode(userId, NOW);
  const result = await linkTelegram({ code, telegramUserId: telegramId, chatId: telegramId }, NOW);
  expect(result.ok).toBe(true);
  return userId;
}

let api: FakeApi;

beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

beforeEach(() => {
  api = new FakeApi();
});

describe("webhook security", () => {
  it("refuses a wrong or missing secret header", async () => {
    const update = messageUpdate(1, "food 12300");
    for (const secret of [null, "wrong", `${SECRET}x`]) {
      const res = await handleWebhookRequest(post(update, secret), { secret: SECRET, api, now: NOW });
      expect(res.status).toBe(401);
    }
    expect(api.sent).toEqual([]);
  });

  it("refuses everything when no secret is configured", async () => {
    const res = await handleWebhookRequest(post(messageUpdate(1, "hi")), { secret: undefined, api });
    expect(res.status).toBe(503);
  });

  it("refuses a body that is not an update", async () => {
    const bad = new Request("http://localhost", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": SECRET },
      body: "not json",
    });
    expect((await handleWebhookRequest(bad, { secret: SECRET, api })).status).toBe(400);
  });

  it("works in private chats only", async () => {
    const userId = await linkedUser(2001);
    await send(api, messageUpdate(2001, "food 12300", { chatType: "group" }));
    expect(api.last().text).toContain("private chats only");
    expect((await listTransactions(userId)).items).toHaveLength(0);
  });
});

describe("repeated updates", () => {
  it("saves a repeated update once", async () => {
    const userId = await linkedUser(2002);
    const update = messageUpdate(2002, "food 12300");
    expect((await send(api, update)).status).toBe(200);
    const again = await send(api, update);
    expect(await again.json()).toEqual({ ok: true, repeat: true });
    expect((await listTransactions(userId)).items).toHaveLength(1);
    expect(api.sent.filter((s) => s.method === "sendMessage")).toHaveLength(1);
  });
});

describe("connecting", () => {
  it("links with a fresh code, once", async () => {
    const userId = await newUser();
    await ensureUserSetup(userId, "km");
    const { code, expiresAt } = await createLinkCode(userId, NOW);
    expect(code).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(10 * 60_000);

    await send(api, messageUpdate(3001, `/start ${code}`));
    expect(api.last().text).toContain("បានភ្ជាប់ហើយ");
    expect((await getLinkForUser(userId))?.telegramUserId).toBe(3001);

    // The same code again, even from another Telegram account, fails
    await send(api, messageUpdate(3002, `/start ${code}`));
    expect(api.last().text).toContain("expired or was already used");
    expect(await getLinkByTelegramUser(3002)).toBeNull();
  });

  it("refuses an expired code", async () => {
    const userId = await newUser();
    await ensureUserSetup(userId, "en");
    const { code } = await createLinkCode(userId, NOW);
    const later = new Date(NOW.getTime() + 10 * 60_000 + 1000);
    expect(await linkTelegram({ code, telegramUserId: 3003, chatId: 3003 }, later)).toEqual({ ok: false, reason: "expired" });
    expect(await getLinkForUser(userId)).toBeNull();
  });

  it("refuses an unknown code and an old code after a new one", async () => {
    expect(await linkTelegram({ code: "x".repeat(32), telegramUserId: 3004, chatId: 3004 }, NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect((await linkTelegram({ code: "short", telegramUserId: 3004, chatId: 3004 }, NOW)).ok).toBe(false);
    const userId = await newUser();
    await ensureUserSetup(userId, "en");
    const first = await createLinkCode(userId, NOW);
    await createLinkCode(userId, NOW);
    expect((await linkTelegram({ code: first.code, telegramUserId: 3005, chatId: 3005 }, NOW)).ok).toBe(false);
  });

  it("stores only a hash of the code", async () => {
    const userId = await newUser();
    await ensureUserSetup(userId, "en");
    const { code } = await createLinkCode(userId, NOW);
    const { rows } = await import("../db");
    const stored = await rows<{ code_hash: string }>(
      (await import("drizzle-orm")).sql`select code_hash from telegram_link_codes where user_id = ${userId}::uuid`,
    );
    expect(stored[0].code_hash).not.toContain(code);
    expect(stored[0].code_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("disconnected users", () => {
  it("refuses a Telegram account that was never connected", async () => {
    await send(api, messageUpdate(4001, "food 12300"));
    expect(api.last().text).toContain("not connected");
    await send(api, callbackUpdate(4001, `u:${shortId(SYSTEM.food)}`));
    expect(api.sent.at(-1)?.callbackText).toContain("not connected");
  });

  it("refuses after disconnecting, and after the account is deleted", async () => {
    const userId = await linkedUser(4002);
    await unlinkTelegram(userId);
    await send(api, messageUpdate(4002, "food 12300"));
    expect(api.last().text).toContain("not connected");
    expect((await listTransactions(userId)).items).toHaveLength(0);

    const other = await linkedUser(4003);
    await deleteAllUserData(other);
    await send(api, messageUpdate(4003, "food 12300"));
    expect(api.last().text).toContain("not connected");
  });
});

describe("messages become records", () => {
  it("handles every form from the plan", async () => {
    const userId = await linkedUser(5001);
    await send(api, messageUpdate(5001, "food 12300"));
    expect(api.last().text).toBe("Saved: Food −៛12,300\n≈ $3.00");
    expect(api.buttons().map((b) => b.split(":")[0])).toEqual(["u", "c"]);

    await send(api, messageUpdate(5001, "អាហារ 12300៛"));
    await send(api, messageUpdate(5001, "fuel $5"));
    expect(api.last().text).toBe("Saved: Transport −$5.00\n≈ ៛20,500\nNote: fuel");
    await send(api, messageUpdate(5001, "+60$ logo"));
    expect(api.last().text).toBe("Saved: Other +$60.00\n≈ ៛246,000\nNote: logo");
    await send(api, messageUpdate(5001, "food ១២៣០០"));

    const { items } = await listTransactions(userId);
    expect(items.map((i) => [i.type, i.amount, i.currency, i.categoryNameEn, i.note, i.source])).toEqual([
      ["expense", "12300.00", "KHR", "Food", null, "telegram"],
      ["income", "60.00", "USD", "Other", "logo", "telegram"],
      ["expense", "5.00", "USD", "Transport", "fuel", "telegram"],
      ["expense", "12300.00", "KHR", "Food", null, "telegram"],
      ["expense", "12300.00", "KHR", "Food", null, "telegram"],
    ]);
    expect(items.every((i) => i.khrPerUsd === "4100.00")).toBe(true);
  });

  it("asks riel or dollars under 1,000, and saves once", async () => {
    const userId = await linkedUser(5002);
    await send(api, messageUpdate(5002, "coffee 5"));
    expect(api.last().text).toBe("5: riel or dollars?");
    const [riel, dollar] = api.buttons();
    expect(riel).toMatch(/^k:.+:KHR$/);

    await send(api, callbackUpdate(5002, dollar));
    expect(api.last().text).toBe("Saved: Food −$5.00\n≈ ៛20,500\nNote: coffee");
    await send(api, callbackUpdate(5002, riel));
    expect(api.last().text).toContain("expired");
    expect((await listTransactions(userId)).items.map((i) => [i.amount, i.currency])).toEqual([["5.00", "USD"]]);
  });

  it("explains when there is no amount or a bad one", async () => {
    await linkedUser(5003);
    await send(api, messageUpdate(5003, "hello"));
    expect(api.last().text).toContain("could not find an amount");
    await send(api, messageUpdate(5003, "food 12300.5៛"));
    expect(api.last().text).toContain("could not read that amount");
  });

  it("uses the Phnom Penh day of the message (17:00 UTC is the next day)", async () => {
    const userId = await linkedUser(5004);
    await send(api, messageUpdate(5004, "food 4100", { date: new Date("2026-12-31T17:00:00Z") }));
    expect((await listTransactions(userId)).items[0].date).toBe("2027-01-01");
  });

  it("saves with the current rate from Settings", async () => {
    const userId = await linkedUser(5005);
    await updateSettings(userId, { khrPerUsd: "4000" });
    await send(api, messageUpdate(5005, "food 4000"));
    expect(api.last().text).toBe("Saved: Food −៛4,000\n≈ $1.00");
    expect((await listTransactions(userId)).items[0].khrPerUsd).toBe("4000.00");
  });
});

describe("buttons and commands", () => {
  it("Undo and Change category", async () => {
    const userId = await linkedUser(6001);
    await send(api, messageUpdate(6001, "gym 20000"));
    const [undo, change] = api.buttons();
    const id = longId(undo.split(":")[1])!;

    await send(api, callbackUpdate(6001, change));
    const choices = api.buttons();
    expect(choices.length).toBeGreaterThanOrEqual(8);
    const transport = choices.find((c) => c.endsWith(shortId(SYSTEM.transport)))!;
    await send(api, callbackUpdate(6001, transport));
    expect(api.last().text).toBe("Saved: Transport −៛20,000\n≈ $4.88\nNote: gym");
    expect((await getTransaction(userId, id)).categoryId).toBe(SYSTEM.transport);

    await send(api, callbackUpdate(6001, undo));
    expect(api.last().text).toBe("Removed: Transport −៛20,000\n≈ $4.88\nNote: gym");
    expect((await listTransactions(userId)).items).toHaveLength(0);
  });

  it("/undo removes the last Telegram record only", async () => {
    const userId = await linkedUser(6002);
    const [wallet] = await listWallets(userId);
    await send(api, messageUpdate(6002, "food 4100"));
    await createTransaction(userId, {
      type: "expense", amount: "1", currency: "USD", walletId: wallet.id, categoryId: SYSTEM.food, date: "2026-12-31",
    });
    await send(api, messageUpdate(6002, "/undo"));
    expect(api.last().text).toBe("Removed: Food −៛4,100\n≈ $1.00");
    await send(api, messageUpdate(6002, "/undo"));
    expect(api.last().text).toBe("There is nothing to undo.");
    expect((await listTransactions(userId)).items.map((i) => i.source)).toEqual(["web"]);
  });

  it("/today /month /year match the sample check", async () => {
    await linkedUser(6003);
    for (const text of ["food 12,300", "transport 20500", "food $8", "+60$ work"]) {
      await send(api, messageUpdate(6003, text));
    }
    await send(api, messageUpdate(6003, "/today"));
    expect(api.last().text).toBe(
      "Today, Thursday, 31 December 2026\nIncome: +$60.00\nSpent: −$16.00\nLeft: $44.00 (៛180,400)\n\nTop spending:\nFood: $11.00\nTransport: $5.00",
    );
    await send(api, messageUpdate(6003, "/month"));
    expect(api.last().text).toMatch(/^December 2026\nIncome: \+\$60\.00\nSpent: −\$16\.00\nLeft: \$44\.00/);
    await send(api, messageUpdate(6003, "/year@KapaoBot"));
    expect(api.last().text).toMatch(/^2026\n/);
  });

  it("/language switches between Khmer and English, /help explains", async () => {
    await linkedUser(6004);
    await send(api, messageUpdate(6004, "/language"));
    expect(api.last().text).toMatch(/^ភាសា៖ ខ្មែរ/);
    await send(api, messageUpdate(6004, "food 12300"));
    expect(api.last().text).toBe("បានរក្សាទុក៖ អាហារ −៛12,300\n≈ $3.00");
    await send(api, messageUpdate(6004, "/language"));
    await send(api, messageUpdate(6004, "/help"));
    expect(api.last().text).toContain("/today /month /year");
  });
});

describe("isolation", () => {
  it("crafted buttons cannot touch another user's records or drafts", async () => {
    const a = await linkedUser(7001);
    const b = await linkedUser(7002);
    await send(api, messageUpdate(7001, "food 12300"));
    const [undo, change] = api.buttons();
    await send(api, messageUpdate(7001, "coffee 5"));
    const [riel] = api.buttons();
    const categoryButton = `s:${undo.split(":")[1]}:${shortId(SYSTEM.transport)}`;

    for (const data of [undo, change, categoryButton]) {
      await send(api, callbackUpdate(7002, data));
      expect(api.sent.at(-1)?.callbackText).toBe("This record is no longer there.");
    }
    await send(api, callbackUpdate(7002, riel));
    expect(api.last().text).toContain("expired");

    const { items } = await listTransactions(a);
    expect(items).toHaveLength(1);
    expect(items[0].categoryId).toBe(SYSTEM.food);
    expect((await listTransactions(b)).items).toHaveLength(0);
    // A's draft is still there for A
    await send(api, callbackUpdate(7001, riel));
    expect(api.last().text).toContain("Saved: Food −៛5");
  });

  it("moving a Telegram account to another Kapao account removes the old link", async () => {
    const first = await linkedUser(7003);
    const second = await newUser();
    await ensureUserSetup(second, "en");
    const { code } = await createLinkCode(second, NOW);
    await linkTelegram({ code, telegramUserId: 7003, chatId: 7003 }, NOW);
    expect(await getLinkForUser(first)).toBeNull();
    expect((await getLinkByTelegramUser(7003))?.userId).toBe(second);
  });
});

describe("daily summary", () => {
  it("is off by default, sends once a day to those who turned it on", async () => {
    const on = await linkedUser(8001);
    await linkedUser(8002);
    await setSummaryOn(on, true);
    await send(api, messageUpdate(8001, "food 4100"));

    const evening = new Date("2026-12-31T13:00:00Z");
    api = new FakeApi();
    expect(await sendDailySummaries(api, evening)).toEqual({ sent: 1, failed: 0 });
    expect(api.sent[0]).toMatchObject({ chatId: 8001 });
    expect(api.sent[0].text).toMatch(/^Your day, Thursday, 31 December 2026\nIncome: \+\$0\.00\nSpent: −\$1\.00/);
    expect(await sendDailySummaries(api, new Date("2026-12-31T13:30:00Z"))).toEqual({ sent: 0, failed: 0 });
    expect(await sendDailySummaries(api, new Date("2027-01-01T13:00:00Z"))).toEqual({ sent: 1, failed: 0 });
  });

  it("keeps going when one chat fails", async () => {
    const user = await linkedUser(8003);
    await setSummaryOn(user, true);
    const failing: BotApi = {
      sendMessage: async () => {
        throw new Error("Forbidden: bot was blocked by the user");
      },
      editMessageText: async () => ({}),
      answerCallbackQuery: async () => ({}),
      downloadFile: async () => new Uint8Array(),
    };
    const result = await sendDailySummaries(failing, new Date("2027-02-01T13:00:00Z"));
    expect(result.failed).toBeGreaterThanOrEqual(1);
  });

  it("the cron route needs the secret", async () => {
    const req = (auth?: string) =>
      new Request("http://localhost/api/cron/daily-summary", { headers: auth ? { authorization: auth } : {} });
    expect((await handleCronRequest(req(), { secret: "cron-secret", api })).status).toBe(401);
    expect((await handleCronRequest(req("Bearer nope"), { secret: "cron-secret", api })).status).toBe(401);
    expect((await handleCronRequest(req("Bearer cron-secret"), { secret: undefined, api })).status).toBe(503);
    const ok = await handleCronRequest(req("Bearer cron-secret"), { secret: "cron-secret", api, now: new Date("2027-03-01T13:00:00Z") });
    expect(ok.status).toBe(200);
  });
});

describe("budget warnings in replies", () => {
  it("adds a line at 80% and at 100%", async () => {
    const userId = await linkedUser(9001);
    await setBudget(userId, { categoryId: SYSTEM.food, month: "2026-12", amount: "10", currency: "USD" });
    await send(api, messageUpdate(9001, "food $7"));
    expect(api.last().text).not.toContain("Budget");
    await send(api, messageUpdate(9001, "food $1"));
    expect(api.last().text).toContain("Budget Food: 80% used ($8.00 of $10.00)");
    await send(api, messageUpdate(9001, "food 12300"));
    expect(api.last().text).toContain("Budget Food: over by $1.00 ($11.00 of $10.00)");
  });
});

describe("AI drafts in Telegram", () => {
  const ai = {
    draft: { found: true, type: "expense", amount: "8.50", currency: "USD", category: "c1", note: "Lucky Supermarket", date: null } as RawDraft,
    calls: [] as string[],
    async extractRecord(input: { text?: string; image?: unknown }) {
      this.calls.push(input.image ? "image" : `text:${input.text}`);
      return { draft: this.draft, inputTokens: 1, outputTokens: 1 };
    },
    async transcribe() {
      this.calls.push("transcribe");
      return "fuel 20500 riel";
    },
    async writeSummary() {
      this.calls.push("summary");
      return { text: "December 2026: you spent $8.50.", inputTokens: 1, outputTokens: 1 };
    },
  };
  const env = { ...process.env };

  beforeEach(() => {
    ai.calls = [];
    setAiProviderForTests(ai);
    process.env.AI_ENABLED = "true";
    process.env.ANTHROPIC_API_KEY = "test";
    process.env.OPENAI_API_KEY = "test";
    process.env.AI_MONTHLY_LIMIT = "30";
  });
  afterEach(() => {
    process.env = { ...env };
    setAiProviderForTests(undefined);
  });

  const photoUpdate = (fromId: number): Update =>
    ({
      update_id: nextUpdateId++,
      message: {
        message_id: 1, date: Math.floor(NOW.getTime() / 1000),
        from: { id: fromId, is_bot: false, first_name: "T" },
        chat: { id: fromId, type: "private", first_name: "T" },
        photo: [
          { file_id: "small", file_unique_id: "s", width: 90, height: 90, file_size: 1000 },
          { file_id: "big", file_unique_id: "b", width: 1280, height: 1280, file_size: 200000 },
        ],
      },
    }) as Update;

  const voiceUpdate = (fromId: number): Update =>
    ({
      update_id: nextUpdateId++,
      message: {
        message_id: 1, date: Math.floor(NOW.getTime() / 1000),
        from: { id: fromId, is_bot: false, first_name: "T" },
        chat: { id: fromId, type: "private", first_name: "T" },
        voice: { file_id: "v1", file_unique_id: "v", duration: 4, mime_type: "audio/ogg", file_size: 9000 },
      },
    }) as Update;

  it("asks for consent first, then reads a receipt photo into a draft; Save saves it", async () => {
    const userId = await linkedUser(10001);
    await send(api, photoUpdate(10001));
    expect(api.last().text).toContain("AI providers");
    expect(api.buttons()).toEqual(["ai:ok"]);
    expect(ai.calls).toEqual([]);

    await send(api, callbackUpdate(10001, "ai:ok"));
    expect(api.last().text).toContain("AI helper is on");

    await send(api, photoUpdate(10001));
    expect(api.downloads.at(-1)).toBe("big");
    expect(api.last().text).toBe("Draft: Food −$8.50\n≈ ៛34,900\nNote: Lucky Supermarket");
    expect((await listTransactions(userId)).items).toEqual([]);

    const [save] = api.buttons();
    await send(api, callbackUpdate(10001, save));
    expect(api.last().text).toBe("Saved: Food −$8.50\n≈ ៛34,900\nNote: Lucky Supermarket");
    const { items } = await listTransactions(userId);
    expect(items.map((i) => [i.amount, i.currency, i.source])).toEqual([["8.50", "USD", "ai"]]);

    // The same button again saves nothing more
    await send(api, callbackUpdate(10001, save));
    expect((await listTransactions(userId)).items).toHaveLength(1);
  });

  it("Cancel saves nothing; a voice note is transcribed then read", async () => {
    const userId = await linkedUser(10002);
    await setAiConsent(userId, true);
    ai.draft = { found: true, type: "expense", amount: "20500", currency: "KHR", category: "c2", note: "fuel", date: null };
    await send(api, voiceUpdate(10002));
    expect(ai.calls).toEqual(["transcribe", "text:fuel 20500 riel"]);
    expect(api.last().text).toBe("Draft: Transport −៛20,500\n≈ $5.00\nNote: fuel");
    const [, cancel] = api.buttons();
    await send(api, callbackUpdate(10002, cancel));
    expect(api.last().text).toBe("Cancelled. Nothing was saved.");
    expect((await listTransactions(userId)).items).toEqual([]);
  });

  it("sends sentences the parser cannot read to the AI, but not ones it can", async () => {
    const userId = await linkedUser(10003);
    await setAiConsent(userId, true);
    await send(api, messageUpdate(10003, "food 12300"));
    expect(ai.calls).toEqual([]);
    await send(api, messageUpdate(10003, "bought noodles for twelve thousand riel"));
    expect(ai.calls).toEqual(["text:bought noodles for twelve thousand riel"]);
    expect(api.last().text).toMatch(/^Draft: /);
  });

  it("falls back to the simple reply when AI is off, and says when the limit is reached", async () => {
    const userId = await linkedUser(10004);
    await setAiConsent(userId, true);
    process.env.AI_ENABLED = "false";
    await send(api, messageUpdate(10004, "bought noodles"));
    expect(api.last().text).toContain("could not find an amount");
    await send(api, photoUpdate(10004));
    expect(api.last().text).toContain("AI helper is off");

    process.env.AI_ENABLED = "true";
    process.env.AI_MONTHLY_LIMIT = "1";
    await send(api, photoUpdate(10004));
    await send(api, photoUpdate(10004));
    expect(api.last().text).toContain("used all your AI uses");
    expect(ai.calls).toHaveLength(1);
  });

  it("/summary writes the month summary from SQL facts", async () => {
    const userId = await linkedUser(10005);
    await setAiConsent(userId, true);
    await send(api, messageUpdate(10005, "/summary"));
    expect(api.last().text).toBe("No AI summary: there are no records this month yet.");
    await send(api, messageUpdate(10005, "food $8.50"));
    await send(api, messageUpdate(10005, "/summary"));
    expect(api.last().text).toBe("December 2026: you spent $8.50.");
  });

  it("another user cannot save or cancel someone else's AI draft", async () => {
    const a = await linkedUser(10006);
    const b = await linkedUser(10007);
    await setAiConsent(a, true);
    await send(api, photoUpdate(10006));
    const [save, cancel] = api.buttons();
    await send(api, callbackUpdate(10007, save));
    await send(api, callbackUpdate(10007, cancel));
    expect(api.last().text).toContain("expired");
    expect((await listTransactions(b)).items).toEqual([]);
    await send(api, callbackUpdate(10006, save));
    expect((await listTransactions(a)).items).toHaveLength(1);
  });
});
