import writeExcelFile, { type Cell, type Row } from "write-excel-file/node";
import { categoryName } from "@/components/category-icon";
import { convert, fromScaled, roundForDisplay, type Currency } from "@/lib/money";
import { guardFormula } from "@/lib/spreadsheet";
import { listDebts } from "../services/debts";
import { monthlyTotals } from "../services/reports";
import type { Locale } from "../services/settings";
import { listWallets } from "../services/wallets";
import { allTransactions, exportTranslator } from "./data";


const USD_FORMAT = "#,##0.00";
const KHR_FORMAT = "#,##0";

/** A text cell. Always a string cell (never a formula), and guarded against formula injection. */
function text(value: string | null | undefined): Cell {
  return { type: String, value: guardFormula(value) };
}

/**
 * A money cell. Amounts are decimal strings; they become numbers only here,
 * rounded for display (cents, whole riel), so the sheet can add them up.
 */
function money(value: string, currency: Currency, converted = false): Cell {
  const places = currency === "USD" ? 2 : 0;
  const rounded = fromScaled(roundForDisplay(value, currency, converted), places);
  return { type: Number, value: Number(rounded), format: currency === "USD" ? USD_FORMAT : KHR_FORMAT };
}

function header(labels: string[]): Row {
  return labels.map((l) => ({ type: String, value: l, fontWeight: "bold" as const }));
}

/** Records, monthly totals, wallets and debts as one .xlsx file. */
export async function buildXlsx(userId: string, locale: Locale): Promise<Buffer> {
  const t = exportTranslator(locale);
  const [records, months, wallets, debts] = await Promise.all([
    allTransactions(userId),
    monthlyTotals(userId),
    listWallets(userId, { includeArchived: true }),
    listDebts(userId),
  ]);

  const recordRows: Row[] = [
    header([
      t("export.date"), t("export.type"), t("export.amount"), t("export.currency"), t("export.rate"),
      t("export.inUsd"), t("export.inKhr"), t("export.wallet"), t("export.category"), t("export.note"),
    ]),
    ...records.map((r) => [
      text(r.date),
      text(t(`add.${r.type}`)),
      money(r.amount, r.currency),
      text(r.currency),
      { type: Number, value: Number(r.khrPerUsd), format: USD_FORMAT },
      money(convert(r.amount, r.currency, "USD", r.khrPerUsd), "USD"),
      money(convert(r.amount, r.currency, "KHR", r.khrPerUsd), "KHR"),
      text(r.walletName),
      text(categoryName(locale, { nameEn: r.categoryNameEn, nameKm: r.categoryNameKm })),
      text(r.note),
    ]),
  ];

  const monthRows: Row[] = [
    header([
      t("export.month_"), `${t("export.income")} USD`, `${t("export.spent")} USD`, `${t("export.saved")} USD`,
      `${t("export.income")} KHR`, `${t("export.spent")} KHR`, `${t("export.saved")} KHR`,
    ]),
    ...months.map((m) => [
      text(m.key),
      money(m.incomeUsd, "USD"), money(m.expenseUsd, "USD"), money(m.netUsd, "USD"),
      money(m.incomeKhr, "KHR", true), money(m.expenseKhr, "KHR", true), money(m.netKhr, "KHR", true),
    ]),
  ];

  const walletRows: Row[] = [
    header([t("export.wallet"), t("export.kind"), t("export.balanceUsd"), t("export.balanceKhr")]),
    ...wallets.map((w) => [
      text(w.archived ? `${w.name} (${t("common.archived")})` : w.name),
      text(t(`wallets.${w.kind}`)),
      money(w.balanceUsd, "USD"),
      money(w.balanceKhr, "KHR"),
    ]),
  ];

  const debtRows: Row[] = [
    header([
      t("export.person"), t("export.direction"), t("export.date"), t("export.amount"), t("export.paid"),
      t("export.remaining"), t("export.currency"), t("export.due"), t("export.note"),
    ]),
    ...debts.map((d) => [
      text(d.person),
      text(t(d.direction === "i_owe" ? "debts.iOwe" : "debts.owedToMe")),
      text(d.date),
      money(d.amount, d.currency),
      money(d.paid, d.currency),
      money(d.remaining, d.currency),
      text(d.currency),
      text(d.dueDate),
      text(d.note),
    ]),
  ];

  const widths = (list: number[]) => list.map((width) => ({ width }));
  return writeExcelFile([
    { sheet: t("export.sheetRecords"), data: recordRows, columns: widths([12, 10, 14, 9, 14, 12, 14, 16, 16, 30]), stickyRowsCount: 1 },
    { sheet: t("export.sheetMonths"), data: monthRows, columns: widths([10, 14, 14, 14, 16, 16, 16]), stickyRowsCount: 1 },
    { sheet: t("export.sheetWallets"), data: walletRows, columns: widths([24, 14, 16, 16]), stickyRowsCount: 1 },
    { sheet: t("export.sheetDebts"), data: debtRows, columns: widths([20, 16, 12, 14, 14, 14, 9, 12, 30]), stickyRowsCount: 1 },
  ]).toBuffer();
}
