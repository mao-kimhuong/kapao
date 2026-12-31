import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setAiProviderForTests, type AiProvider, type RawDraft } from "../ai/provider";
import { rows } from "../db";
import { setupTestDb, SYSTEM } from "../test/db";
import { deleteAllUserData } from "./account";
import { draftFromImage, draftFromText, draftFromVoice, monthSummary, numbersMatchFacts, summaryFacts } from "./ai";
import { getAiStatus, setAiConsent } from "./ai-usage";
import { createCategory } from "./categories";
import { ensureUserSetup } from "./settings";
import { createTransaction, listTransactions } from "./transactions";
import { listWallets } from "./wallets";
import { sql } from "drizzle-orm";

const NOW = new Date("2026-12-31T05:00:00Z");

/** A fake provider: answers are set per test; calls are recorded. */
class FakeProvider implements AiProvider {
  draft: RawDraft = { found: true, type: "expense", amount: "15000", currency: "KHR", category: "c1", note: "lunch", date: null };
  summary = "In December 2026 you spent $16.00.";
  transcript = "lunch 15000 riel";
  fail = false;
  calls: { kind: string; categories?: string[]; text?: string; image?: boolean }[] = [];
  async extractRecord(input: { text?: string; image?: unknown }, context: { categories: { key: string; name: string }[] }) {
    if (this.fail) throw new Error("provider down");
    this.calls.push({ kind: "extract", categories: context.categories.map((c) => c.name), text: input.text, image: Boolean(input.image) });
    return { draft: this.draft, inputTokens: 100, outputTokens: 20 };
  }
  async transcribe() {
    this.calls.push({ kind: "transcribe" });
    return this.transcript;
  }
  async writeSummary() {
    this.calls.push({ kind: "summary" });
    return { text: this.summary, inputTokens: 50, outputTokens: 30 };
  }
}

let newUser: () => Promise<string>;
let fake: FakeProvider;
const env = { ...process.env };

beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});
beforeEach(() => {
  fake = new FakeProvider();
  setAiProviderForTests(fake);
  process.env.AI_ENABLED = "true";
  process.env.ANTHROPIC_API_KEY = "test";
  process.env.OPENAI_API_KEY = "test";
  process.env.AI_MONTHLY_LIMIT = "30";
});
afterAll(() => {
  process.env = env;
  setAiProviderForTests(undefined);
});

async function user(consent = true) {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  if (consent) await setAiConsent(userId, true);
  return userId;
}

describe("the guard", () => {
  it("is off unless AI_ENABLED=true", async () => {
    const userId = await user();
    process.env.AI_ENABLED = "false";
    await expect(draftFromText(userId, "lunch 15000", NOW)).rejects.toThrow("ai_off");
    expect(fake.calls).toEqual([]);
    expect((await getAiStatus(userId, NOW)).enabled).toBe(false);
  });

  it("needs the user to accept the notice first", async () => {
    const userId = await user(false);
    await expect(draftFromText(userId, "lunch 15000", NOW)).rejects.toThrow("ai_consent");
    expect(fake.calls).toEqual([]);
  });

  it("allows 30 uses a month, then refuses; a new month starts again", async () => {
    const userId = await user();
    process.env.AI_MONTHLY_LIMIT = "3";
    for (let i = 0; i < 3; i++) await draftFromText(userId, `lunch ${i}`, NOW);
    await expect(draftFromText(userId, "one more", NOW)).rejects.toThrow("ai_limit");
    expect(fake.calls).toHaveLength(3);
    expect(await getAiStatus(userId, NOW)).toMatchObject({ used: 3, limit: 3, remaining: 0 });
    // 17:00 UTC on 31 December is already January in Phnom Penh
    await expect(draftFromText(userId, "new month", new Date("2026-12-31T17:00:00Z"))).resolves.toBeTruthy();
  });

  it("gives the use back when the provider fails", async () => {
    const userId = await user();
    fake.fail = true;
    await expect(draftFromText(userId, "lunch", NOW)).rejects.toThrow("ai_failed");
    expect((await getAiStatus(userId, NOW)).used).toBe(0);
  });

  it("keeps no content: only kind, month and token counts", async () => {
    const userId = await user();
    await draftFromText(userId, "secret lunch note 15000", NOW);
    const stored = await rows<Record<string, unknown>>(sql`select * from ai_usage where user_id = ${userId}::uuid`);
    expect(Object.keys(stored[0]).sort()).toEqual(["created_at", "id", "input_tokens", "kind", "month", "output_tokens", "user_id"]);
    expect(JSON.stringify(stored)).not.toContain("secret");
  });
});

describe("drafts", () => {
  it("turns text into a checked draft and saves nothing", async () => {
    const userId = await user();
    const draft = await draftFromText(userId, "lunch with Dara 15,000 riel", NOW);
    expect(draft).toEqual({ type: "expense", amount: "15000", currency: "KHR", categoryId: SYSTEM.food, note: "lunch", date: "2026-12-31" });
    expect((await listTransactions(userId)).items).toEqual([]);
    // The model sees only this user's categories (system + own), never another user's
    const other = await user();
    await createCategory(other, { name: "Other user's secret", type: "expense" });
    await draftFromText(userId, "x 1000", NOW);
    expect(fake.calls.at(-1)?.categories?.some((c) => c.includes("secret"))).toBe(false);
  });

  it("checks the model's answer like user input", async () => {
    const userId = await user();
    fake.draft = { ...fake.draft, amount: "12.5", currency: "KHR" };
    await expect(draftFromText(userId, "x", NOW)).rejects.toThrow("ai_unreadable");
    fake.draft = { ...fake.draft, amount: "0", currency: "USD" };
    await expect(draftFromText(userId, "x", NOW)).rejects.toThrow("ai_unreadable");
    fake.draft = { ...fake.draft, found: false };
    await expect(draftFromText(userId, "hello", NOW)).rejects.toThrow("ai_unreadable");

    // Unknown category key, or one of the wrong type: Other
    fake.draft = { found: true, type: "income", amount: "60", currency: "USD", category: "c1", note: "", date: "2030-01-01" };
    const d = await draftFromText(userId, "x", NOW);
    expect(d).toMatchObject({ categoryId: "00000000-0000-4000-8000-000000000015", note: null, date: "2026-12-31", amount: "60.00" });
    fake.draft = { ...fake.draft, category: "c999", date: "2026-12-30" };
    expect((await draftFromText(userId, "x", NOW)).date).toBe("2026-12-30");
  });

  it("reads a receipt photo, and refuses wrong file types or sizes", async () => {
    const userId = await user();
    fake.draft = { found: true, type: "expense", amount: "8.50", currency: "USD", category: "c1", note: "Lucky Supermarket", date: "2026-12-29" };
    const d = await draftFromImage(userId, { mediaType: "image/jpeg", data: new Uint8Array([1, 2, 3]) }, NOW);
    expect(d).toMatchObject({ amount: "8.50", currency: "USD", date: "2026-12-29" });
    expect(fake.calls.at(-1)?.image).toBe(true);
    await expect(draftFromImage(userId, { mediaType: "application/pdf", data: new Uint8Array([1]) }, NOW)).rejects.toThrow("invalid");
    await expect(draftFromImage(userId, { mediaType: "image/png", data: new Uint8Array(5 * 1024 * 1024) }, NOW)).rejects.toThrow("invalid");
  });

  it("reads a voice note as one use, and needs the speech key", async () => {
    const userId = await user();
    const d = await draftFromVoice(userId, { mediaType: "audio/webm;codecs=opus", data: new Uint8Array([1]), filename: "note.webm" }, NOW);
    expect(d.amount).toBe("15000");
    expect(fake.calls.map((c) => c.kind)).toEqual(["transcribe", "extract"]);
    expect(fake.calls[1].text).toBe("lunch 15000 riel");
    expect((await getAiStatus(userId, NOW)).used).toBe(1);
    delete process.env.OPENAI_API_KEY;
    await expect(draftFromVoice(userId, { mediaType: "audio/ogg", data: new Uint8Array([1]), filename: "v.ogg" }, NOW)).rejects.toThrow("ai_off");
    await expect(draftFromVoice(userId, { mediaType: "video/mp4", data: new Uint8Array([1]), filename: "v.mp4" }, NOW)).rejects.toThrow("invalid");
  });
});

describe("monthly summary", () => {
  async function withSample() {
    const userId = await user();
    const [wallet] = await listWallets(userId);
    const add = (amount: string, currency: "USD" | "KHR", categoryId = SYSTEM.food, type = "expense") =>
      createTransaction(userId, { type, amount, currency, walletId: wallet.id, categoryId, date: "2026-12-31" });
    await add("12300", "KHR");
    await add("20500", "KHR", SYSTEM.transport);
    await add("8", "USD");
    await add("60", "USD", SYSTEM.work, "income");
    return userId;
  }

  it("gives the model only SQL facts", async () => {
    const userId = await withSample();
    const facts = await summaryFacts(userId, "2026-12", "en");
    expect(facts).toMatchObject({
      month: "December 2026",
      records: "4",
      income: "$60.00 (៛246,000)",
      spent: "$16.00 (៛65,600)",
      saved: "$44.00 (៛180,400)",
      topSpending: ["Food: $11.00", "Transport: $5.00"],
    });
  });

  it("shows the AI text when every number comes from the facts, and reuses it", async () => {
    const userId = await withSample();
    fake.summary = "In December 2026 you earned $60.00 and spent $16.00, so you saved $44.00. Food was the biggest at $11.00.";
    expect(await monthSummary(userId, "2026-12", "en", NOW)).toEqual({ text: fake.summary, aiWritten: true });
    await monthSummary(userId, "2026-12", "en", NOW);
    expect(fake.calls.filter((c) => c.kind === "summary")).toHaveLength(1);
    expect((await getAiStatus(userId, NOW)).used).toBe(1);
  });

  it("refuses AI text with a number that is not in the facts", async () => {
    const userId = await withSample();
    fake.summary = "You spent $17.00 this month and could invest $500 in gold.";
    const result = await monthSummary(userId, "2026-12", "en", NOW);
    expect(result?.aiWritten).toBe(false);
    expect(result?.text).toContain("$16.00");
    expect(result?.text).not.toContain("17.00");
  });

  it("returns nothing for an empty month without calling the model", async () => {
    const userId = await user();
    expect(await monthSummary(userId, "2026-12", "en", NOW)).toBeNull();
    expect(fake.calls).toEqual([]);
  });

  it("checks numbers in Khmer digits too", () => {
    const facts = { spent: "$16.00", month: "ធ្នូ 2026" };
    expect(numbersMatchFacts("ខែធ្នូ 2026 អ្នកចំណាយ $16.00", facts)).toBe(true);
    expect(numbersMatchFacts("អ្នកចំណាយ $១៧.០០", facts)).toBe(false);
  });
});

describe("account deletion", () => {
  it("removes AI usage and summaries", async () => {
    const userId = await user();
    await draftFromText(userId, "lunch 15000", NOW);
    await deleteAllUserData(userId);
    const left = await rows<{ n: number }>(sql`select count(*)::int as n from ai_usage where user_id = ${userId}::uuid`);
    expect(left[0].n).toBe(0);
  });
});
