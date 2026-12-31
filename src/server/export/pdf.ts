import path from "node:path";
import PDFDocument from "pdfkit";
import { categoryName } from "@/components/category-icon";
import { formatDayMonth, formatLongDate, formatPeriod, isValidPeriod, periodRange, todayIn } from "@/lib/dates";
import { convert, formatMoney, formatTotal, otherCurrency, percentOf } from "@/lib/money";
import { ServiceError } from "../services/errors";
import { getReport } from "../services/reports";
import { getSettings, type Locale } from "../services/settings";
import { allTransactions, exportTranslator } from "./data";

const FONT_DIR = path.join(process.cwd(), "src/server/export/fonts");
const FONTS = {
  latin: path.join(FONT_DIR, "NotoSans-Regular.ttf"),
  latinBold: path.join(FONT_DIR, "NotoSans-Bold.ttf"),
  khmer: path.join(FONT_DIR, "NotoSansKhmer-Regular.ttf"),
  khmerBold: path.join(FONT_DIR, "NotoSansKhmer-Bold.ttf"),
};

const COLOURS = { text: "#111827", muted: "#4B5563", primary: "#1D4ED8", success: "#15803D", line: "#E5E7EB", soft: "#F4F6F9" };

/** Khmer letters, signs and symbols (៛ included). */
const KHMER = /[ក-៿᧠-᧿]/;
/** Characters that belong to whichever run they are in (spaces, punctuation both fonts have). */
const NEUTRAL = /[\s,.​]/;

/**
 * Splits text into runs that need the Khmer font and runs that need the
 * Latin font. Noto Sans Khmer has no Latin letters or digits, and Noto Sans
 * has no Khmer, so each run is drawn with its own embedded font.
 */
export function scriptRuns(text: string): { text: string; khmer: boolean }[] {
  const runs: { text: string; khmer: boolean }[] = [];
  for (const ch of text) {
    const last = runs[runs.length - 1];
    if (last && NEUTRAL.test(ch)) {
      last.text += ch;
      continue;
    }
    const khmer = KHMER.test(ch);
    if (last && last.khmer === khmer) last.text += ch;
    else runs.push({ text: ch, khmer });
  }
  return runs;
}

/** Khmer vowel signs, coeng and other marks that must not be cut off from their letter. */
const KHMER_MARK = /[឴-៓៝]/;

type Doc = InstanceType<typeof PDFDocument>;
type TextOptions = { size?: number; bold?: boolean; width?: number; align?: "left" | "right"; color?: string };

function runFont(run: { khmer: boolean }, bold: boolean): string {
  return run.khmer ? (bold ? "khmerBold" : "khmer") : bold ? "latinBold" : "latin";
}

function measure(doc: Doc, text: string, size: number, bold: boolean): number {
  return scriptRuns(text).reduce((w, r) => w + doc.font(runFont(r, bold)).fontSize(size).widthOfString(r.text), 0);
}

/** Shortens text to fit a width, never splitting a Khmer letter from its marks. */
function fit(doc: Doc, text: string, width: number, size: number, bold: boolean): string {
  if (measure(doc, text, size, bold) <= width) return text;
  let chars = [...text];
  while (chars.length > 0 && measure(doc, `${chars.join("")}…`, size, bold) > width) {
    chars = chars.slice(0, -1);
    while (chars.length > 0 && (KHMER_MARK.test(chars[chars.length - 1]) || chars[chars.length - 1] === "្")) {
      chars = chars.slice(0, -1);
    }
  }
  return `${chars.join("").trimEnd()}…`;
}

/** Writes one line of mixed Khmer and Latin text at (x, y). */
function write(doc: Doc, raw: string, x: number, y: number, opts: TextOptions = {}): void {
  const { size = 10, bold = false, width, align = "left", color = COLOURS.text } = opts;
  const text = width ? fit(doc, raw, width, size, bold) : raw;
  let cx = align === "right" && width ? x + width - measure(doc, text, size, bold) : x;
  doc.fillColor(color);
  for (const run of scriptRuns(text)) {
    doc.font(runFont(run, bold)).fontSize(size).text(run.text, cx, y, { lineBreak: false });
    cx += doc.widthOfString(run.text);
  }
}

/** A month report: totals, spending by category and every record, in the user's language. */
export async function buildMonthPdf(userId: string, month: string, locale: Locale): Promise<Buffer> {
  if (!isValidPeriod("month", month)) throw new ServiceError("invalid", "month");
  const t = exportTranslator(locale);
  const settings = await getSettings(userId);
  const { from, to } = periodRange("month", month);
  const [report, records] = await Promise.all([
    getReport(userId, "month", month),
    allTransactions(userId, { from, to }),
  ]);
  const main = settings.mainCurrency;
  const other = otherCurrency(main);
  const total = (usd: string, khr: string, currency = main) => formatTotal({ usd, khr }, currency);
  const periodLabel = formatPeriod(locale, "month", month);

  const doc = new PDFDocument({
    size: "A4",
    margin: 40,
    bufferPages: true,
    font: FONTS.latin,
    info: { Title: `Kapao · ${t("export.pdfTitle")} · ${periodLabel}`, Author: "Kapao", Creator: "Kapao" },
  });
  doc.registerFont("latin", FONTS.latin);
  doc.registerFont("latinBold", FONTS.latinBold);
  doc.registerFont("khmer", FONTS.khmer);
  doc.registerFont("khmerBold", FONTS.khmerBold);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on("end", () => resolve()));

  const left = 40;
  const right = doc.page.width - 40;
  const width = right - left;
  const bottom = doc.page.height - 50;
  let y = 40;

  // Title
  write(doc, t("common.brand"), left, y, { size: 20, bold: true, color: COLOURS.primary });
  write(doc, t("export.made", { date: formatLongDate(locale, todayIn(settings.timezone)) }), left, y + 6, {
    size: 9, width, align: "right", color: COLOURS.muted,
  });
  y += 36;
  write(doc, `${t("export.pdfTitle")} · ${periodLabel}`, left, y, { size: 15, bold: true });
  y += 34;

  // Totals
  const boxes = [
    { label: t("export.income"), main: total(report.totals.incomeUsd, report.totals.incomeKhr), sub: total(report.totals.incomeUsd, report.totals.incomeKhr, other) },
    { label: t("export.spent"), main: total(report.totals.expenseUsd, report.totals.expenseKhr), sub: total(report.totals.expenseUsd, report.totals.expenseKhr, other) },
    { label: t("export.saved"), main: total(report.totals.netUsd, report.totals.netKhr), sub: total(report.totals.netUsd, report.totals.netKhr, other), colour: report.totals.netUsd.startsWith("-") ? COLOURS.text : COLOURS.success },
  ];
  const boxWidth = (width - 20) / 3;
  boxes.forEach((b, i) => {
    const bx = left + i * (boxWidth + 10);
    doc.roundedRect(bx, y, boxWidth, 66, 8).fill(COLOURS.soft);
    write(doc, b.label, bx + 10, y + 8, { size: 9, color: COLOURS.muted, width: boxWidth - 20 });
    write(doc, b.main, bx + 10, y + 24, { size: 15, bold: true, color: b.colour, width: boxWidth - 20 });
    write(doc, b.sub, bx + 10, y + 46, { size: 9, color: COLOURS.muted, width: boxWidth - 20 });
  });
  y += 86;

  // Spending by category
  if (report.byCategory.length > 0) {
    write(doc, t("export.byCategory"), left, y, { size: 12, bold: true });
    y += 22;
    const max = report.byCategory[0];
    for (const c of report.byCategory) {
      const value = main === "USD" ? c.usd : c.khr;
      const maxValue = main === "USD" ? max.usd : max.khr;
      write(doc, categoryName(locale, c), left, y, { size: 10, width: 160 });
      write(doc, total(c.usd, c.khr), right - 100, y, { size: 10, bold: true, width: 100, align: "right" });
      const barX = left + 170;
      const barWidth = width - 280;
      doc.roundedRect(barX, y + 6, barWidth, 5, 2.5).fill(COLOURS.line);
      doc.roundedRect(barX, y + 6, Math.max(2, (barWidth * percentOf(value, maxValue)) / 100), 5, 2.5).fill(COLOURS.primary);
      y += 20;
    }
    y += 14;
  }

  // Records
  write(doc, t("export.records"), left, y, { size: 12, bold: true });
  y += 22;
  const cols = { date: left, category: left + 52, note: left + 150, amount: right - 170, converted: right - 80 };
  const tableHeader = () => {
    write(doc, t("export.date"), cols.date, y, { size: 8.5, color: COLOURS.muted });
    write(doc, t("export.category"), cols.category, y, { size: 8.5, color: COLOURS.muted });
    write(doc, t("export.note"), cols.note, y, { size: 8.5, color: COLOURS.muted });
    write(doc, t("export.amount"), cols.amount, y, { size: 8.5, color: COLOURS.muted, width: 85, align: "right" });
    // Every record in the main currency, so the column reads as one currency
    write(doc, main === "USD" ? t("export.inUsd") : t("export.inKhr"), cols.converted, y, {
      size: 8.5, color: COLOURS.muted, width: 80, align: "right",
    });
    y += 16;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor(COLOURS.line).stroke();
    y += 6;
  };

  if (records.length === 0) {
    write(doc, t("export.noRecords"), left, y, { size: 10, color: COLOURS.muted });
  } else {
    tableHeader();
    // Oldest first reads like a notebook
    for (const r of [...records].reverse()) {
      if (y > bottom - 20) {
        doc.addPage();
        y = 40;
        tableHeader();
      }
      const income = r.type === "income";
      write(doc, formatDayMonth(locale, r.date), cols.date, y, { size: 9, width: 48 });
      write(doc, categoryName(locale, { nameEn: r.categoryNameEn, nameKm: r.categoryNameKm }), cols.category, y, { size: 9, width: 94 });
      write(doc, r.note ?? "", cols.note, y, { size: 9, width: cols.amount - cols.note - 8, color: COLOURS.muted });
      write(doc, formatMoney(r.amount, r.currency, { sign: income ? "plus" : "minus" }), cols.amount, y, {
        size: 9, bold: true, width: 85, align: "right", color: income ? COLOURS.success : COLOURS.text,
      });
      write(doc, formatMoney(convert(r.amount, r.currency, main, r.khrPerUsd), main, { converted: r.currency !== main }), cols.converted, y, {
        size: 9, width: 80, align: "right", color: COLOURS.muted,
      });
      y += 18;
    }
  }

  // Page numbers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Below the bottom margin pdfkit would start a new page, so drop it for the footer
    doc.page.margins.bottom = 0;
    write(doc, `Kapao · ${periodLabel} · ${t("export.page", { page: i + 1 })}`, left, doc.page.height - 32, {
      size: 8, width, align: "right", color: COLOURS.muted,
    });
  }

  doc.end();
  await done;
  return Buffer.concat(chunks);
}
