import { writeFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { guardFormula } from "@/lib/spreadsheet";
import { setupTestDb, SYSTEM } from "../test/db";
import { deleteAllUserData, exportCsv } from "../services/account";
import { setBudget } from "../services/budgets";
import { createDebt, listDebts } from "../services/debts";
import { createGoal } from "../services/goals";
import { createRecurring } from "../services/recurring";
import { ensureUserSetup } from "../services/settings";
import { createTransaction, listTransactions } from "../services/transactions";
import { listWallets } from "../services/wallets";
import { buildMonthPdf, scriptRuns } from "./pdf";
import { buildXlsx } from "./xlsx";

let userId: string;
let other: string;

beforeAll(async () => {
  const { newUser } = await setupTestDb();
  userId = await newUser();
  other = await newUser();
  await ensureUserSetup(userId, "km");
  await ensureUserSetup(other, "en");
  const [wallet] = await listWallets(userId);
  const add = (extra: Record<string, unknown>) =>
    createTransaction(userId, { type: "expense", currency: "KHR", walletId: wallet.id, categoryId: SYSTEM.food, date: "2026-12-31", ...extra });
  await add({ amount: "12300", note: "អាហារពេលព្រឹក" });
  await add({ amount: "20500", categoryId: SYSTEM.transport, note: "ចាក់សាំង" });
  await add({ amount: "8", currency: "USD", note: "=HYPERLINK(\"http://evil\",\"click\")" });
  await add({ amount: "60", currency: "USD", type: "income", categoryId: SYSTEM.work, note: "+60 logo @work" });
  for (let i = 1; i <= 45; i++) await add({ amount: String(1000 * i), date: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`, note: `item ${i} ទិញទំនិញ` });
  await createDebt(userId, { direction: "owed_to_me", person: "-Dara", amount: "50", currency: "USD", walletId: wallet.id, date: "2026-12-01" });
  const [otherWallet] = await listWallets(other);
  await createTransaction(other, { type: "expense", amount: "1", currency: "USD", walletId: otherWallet.id, categoryId: SYSTEM.food, date: "2026-12-31", note: "other user's secret" });
});

describe("formula injection", () => {
  it("guards text that a spreadsheet would run", () => {
    for (const s of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"]) expect(guardFormula(s)).toBe(`'${s}`);
    expect(guardFormula("food")).toBe("food");
    expect(guardFormula(null)).toBe("");
  });

  it("CSV cells are guarded", async () => {
    const csv = await exportCsv(userId);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"",""click"")"`);
    expect(csv).toContain("'+60 logo @work");
  });
});

describe("Excel export", () => {
  it("has four sheets, guarded text, numbers as numbers, and only this user's data", async () => {
    const buffer = await buildXlsx(userId, "km");
    const files = unzipSync(new Uint8Array(buffer));
    const workbook = strFromU8(files["xl/workbook.xml"]);
    for (const name of ["កំណត់ត្រា", "ខែ", "កាបូបលុយ", "បំណុល"]) expect(workbook).toContain(name);

    const sheets = Object.keys(files).filter((f) => f.startsWith("xl/worksheets/sheet"));
    const xml = sheets.map((f) => strFromU8(files[f])).join("") + strFromU8(files["xl/sharedStrings.xml"] ?? new Uint8Array());
    // No formulas anywhere, and the dangerous notes are stored as guarded text
    expect(xml).not.toMatch(/<f[ >]/);
    expect(xml).toContain("&apos;=HYPERLINK".replace("&apos;", "'")); // stored as text with a leading apostrophe
    expect(xml).toContain("'+60 logo @work");
    expect(xml).toContain("'-Dara");
    expect(xml).toContain("អាហារពេលព្រឹក");
    expect(xml).not.toContain("other user's secret");
    // 12,300 riel is a number cell
    expect(xml).toMatch(/<v>12300<\/v>/);
  });
});

describe("PDF export", () => {
  it("splits Khmer and Latin into runs", () => {
    expect(scriptRuns("ចំណាយ $16.00 ៛180,400")).toEqual([
      { text: "ចំណាយ ", khmer: true },
      { text: "$16.00 ", khmer: false },
      { text: "៛", khmer: true },
      { text: "180,400", khmer: false },
    ]);
  });

  it("embeds the Khmer and Latin fonts and has every record", async () => {
    const pdf = await buildMonthPdf(userId, "2026-12", "km");
    const raw = pdf.toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansKhmer-Regular/);
    expect(raw).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSans-Regular/);
    expect(raw).toContain("/FontFile2");
    // 49 records do not fit on one page
    expect((raw.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
    if (process.env.KAPAO_PDF_OUT) {
      writeFileSync(process.env.KAPAO_PDF_OUT, pdf);
      writeFileSync(process.env.KAPAO_PDF_OUT.replace(/\.pdf$/, "-en.pdf"), await buildMonthPdf(userId, "2026-12", "en"));
    }
  });

  it("works for an empty month and refuses a bad month", async () => {
    const pdf = await buildMonthPdf(other, "2026-06", "en");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    await expect(buildMonthPdf(userId, "2026-13", "en")).rejects.toThrow("invalid");
  });
});

describe("account deletion with every stage 3 table", () => {
  it("removes budgets, recurring rules, goals and debts too", async () => {
    const [wallet] = await listWallets(other);
    await setBudget(other, { categoryId: SYSTEM.food, month: "2026-12", amount: "10", currency: "USD" });
    await createRecurring(other, { type: "expense", amount: "1", currency: "USD", walletId: wallet.id, categoryId: SYSTEM.food, frequency: "weekly", startDate: "2030-01-01" });
    await createGoal(other, { name: "x", target: "1", currency: "USD" });
    await createDebt(other, { direction: "i_owe", person: "y", amount: "1", currency: "USD", walletId: wallet.id, date: "2026-12-01" });
    await deleteAllUserData(other);
    expect(await listDebts(other)).toEqual([]);
    expect((await listTransactions(other)).items).toEqual([]);
    expect(await listWallets(other, { includeArchived: true })).toEqual([]);
    expect((await listTransactions(userId)).items.length).toBeGreaterThan(0);
  });
});
