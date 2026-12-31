import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { categoryName } from "@/components/category-icon";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RecordRow } from "@/components/record-row";
import { Link } from "@/i18n/navigation";
import {
  daysInMonth,
  formatDayMonth,
  formatPeriod,
  isValidPeriod,
  makeDate,
  monthName,
  periodOf,
  periodRange,
  shiftPeriod,
  todayIn,
  type PeriodKind,
} from "@/lib/dates";
import { formatTotal, percentChange, roundForDisplay } from "@/lib/money";
import { getContext } from "@/server/context";
import { getReport, type SeriesPoint } from "@/server/services/reports";
import { listTransactions } from "@/server/services/transactions";
import { getAiStatus } from "@/server/services/ai-usage";
import { AiSummary } from "./ai-summary";
import { Bars, type Bar } from "./bars";

export async function generateMetadata() {
  const t = await getTranslations("reports");
  return { title: t("title") };
}

const KINDS: PeriodKind[] = ["day", "month", "year"];

export default async function ReportsPage({ searchParams }: PageProps<"/[locale]/reports">) {
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const params = await searchParams;
  const today = todayIn(settings.timezone);
  const kind: PeriodKind = KINDS.includes(params.view as PeriodKind) ? (params.view as PeriodKind) : "month";
  const period =
    typeof params.p === "string" && isValidPeriod(kind, params.p) ? params.p : periodOf(kind, today);

  const [report, dayRecords, ai] = await Promise.all([
    getReport(userId, kind, period),
    kind === "day" ? listTransactions(userId, { from: period, to: period, limit: 100 }) : null,
    getAiStatus(userId),
  ]);
  const main = settings.mainCurrency;
  const total = (usd: string, khr: string, sign?: "plus" | "minus") => formatTotal({ usd, khr }, main, sign);
  const amountOf = (p: { expenseUsd: string; expenseKhr: string }) => (main === "USD" ? p.expenseUsd : p.expenseKhr);

  const prev = shiftPeriod(kind, period, -1);
  const next = shiftPeriod(kind, period, 1);
  const nextIsFuture = periodRange(kind, next).from > today;
  const href = (k: PeriodKind, p: string) => `/reports?view=${k}&p=${p}`;
  // Switching Day / Month / Year keeps the day you are looking at (never after today)
  const end = periodRange(kind, period).to;
  const anchor = end > today ? today : end;

  // Compare spending with the previous period
  const pct = percentChange(report.totals[main === "USD" ? "expenseUsd" : "expenseKhr"], report.previous[main === "USD" ? "expenseUsd" : "expenseKhr"], main);
  const prevLabel =
    kind === "day"
      ? t("reports.prevDay")
      : kind === "month"
        ? t("reports.prevMonth", { month: monthName(locale, Number(prev.slice(5, 7))) })
        : t("reports.prevYear", { year: prev });
  const compare =
    pct === null ? null : pct === 0 ? t("reports.same", { period: prevLabel }) : t(pct < 0 ? "reports.less" : "reports.more", { pct: Math.abs(pct), period: prevLabel });

  // Bars: every day of the month, or every month of the year, zero when empty
  let bars: Bar[] = [];
  let axis: string[] = [];
  if (kind !== "day") {
    const byKey = new Map<string, SeriesPoint>(report.series.map((p) => [p.key, p]));
    const keys =
      kind === "month"
        ? Array.from({ length: daysInMonth(Number(period.slice(0, 4)), Number(period.slice(5, 7))) }, (_, i) =>
            makeDate(Number(period.slice(0, 4)), Number(period.slice(5, 7)), i + 1),
          )
        : Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, "0")}`);
    const values = keys.map((k) => roundForDisplay(byKey.get(k) ? amountOf(byKey.get(k)!) : "0", main, true));
    const max = values.reduce((m, v) => (v > m ? v : m), 0n);
    bars = keys.map((k, i) => {
      const label = kind === "month" ? formatDayMonth(locale, k) : monthName(locale, i + 1);
      const amount = byKey.get(k) ? total(byKey.get(k)!.expenseUsd, byKey.get(k)!.expenseKhr) : total("0", "0");
      return {
        key: k,
        label,
        value: t("reports.chartLabel", { label, amount }),
        height: max > 0n ? Number((values[i] * 100n) / max) : 0,
      };
    });
    axis =
      kind === "month"
        ? ["1", "8", "16", "24", String(keys.length)]
        : [1, 4, 7, 10, 12].map((m) => (locale === "km" ? String(m) : monthName("en", m).slice(0, 3)));
  }
  const lastWithData = [...report.series].reverse().find((p) => roundForDisplay(amountOf(p), main, true) > 0n)?.key ?? null;
  const maxCategory = report.byCategory.reduce((m, c) => {
    const v = roundForDisplay(main === "USD" ? c.usd : c.khr, main, true);
    return v > m ? v : m;
  }, 0n);

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title={t("reports.title")} />

      <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface p-1">
        {KINDS.map((k) => (
          <Link
            key={k}
            href={href(k, periodOf(k, anchor))}
            aria-current={k === kind ? "page" : undefined}
            className={`flex h-12 items-center justify-center rounded-[10px] font-semibold ${
              k === kind ? "bg-primary text-on-primary" : "text-text"
            }`}
          >
            {t(`reports.${k}`)}
          </Link>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <Link
          href={href(kind, prev)}
          aria-label={t("reports.previous")}
          className="-ml-3 flex h-12 w-12 items-center justify-center text-primary"
        >
          <ChevronLeft size={24} aria-hidden />
        </Link>
        <h2 className="text-center text-xl leading-8 font-semibold">{formatPeriod(locale, kind, period)}</h2>
        {nextIsFuture ? (
          <span aria-hidden className="-mr-3 flex h-12 w-12 items-center justify-center text-border-strong">
            <ChevronRight size={24} />
          </span>
        ) : (
          <Link
            href={href(kind, next)}
            aria-label={t("reports.next")}
            className="-mr-3 flex h-12 w-12 items-center justify-center text-primary"
          >
            <ChevronRight size={24} aria-hidden />
          </Link>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="min-w-0">
          <p className="text-sm leading-6 text-muted">{t("reports.income")}</p>
          <p className="truncate text-xl leading-[30px] font-bold">{total(report.totals.incomeUsd, report.totals.incomeKhr)}</p>
        </div>
        <div className="min-w-0">
          <p className="text-sm leading-6 text-muted">{t("reports.spent")}</p>
          <p className="truncate text-xl leading-[30px] font-bold">{total(report.totals.expenseUsd, report.totals.expenseKhr)}</p>
        </div>
        <div className="min-w-0">
          <p className="text-sm leading-6 text-muted">{t("reports.saved")}</p>
          <p className={`truncate text-xl leading-[30px] font-bold ${report.totals.netUsd.startsWith("-") ? "text-text" : "text-success"}`}>
            {total(report.totals.netUsd, report.totals.netKhr)}
          </p>
        </div>
      </div>

      {report.totals.count === 0 ? (
        <EmptyState title={t("reports.empty")} />
      ) : (
        <>
          {kind !== "day" ? (
            <section className="rounded-[16px] bg-surface px-3 pt-3 pb-2">
              <h3 className="font-semibold">{t(kind === "month" ? "reports.byDay" : "reports.byMonth")}</h3>
              <Bars bars={bars} axis={axis} initial={lastWithData} />
              {compare ? <p className={`text-sm leading-6 font-semibold ${pct !== null && pct > 0 ? "text-warning" : "text-success"}`}>{compare}</p> : null}
            </section>
          ) : compare ? (
            <p className={`text-sm leading-6 font-semibold ${pct !== null && pct > 0 ? "text-warning" : "text-success"}`}>{compare}</p>
          ) : null}

          <section>
            <h3 className="mb-1 font-semibold">{t("reports.byCategory")}</h3>
            {report.byCategory.length === 0 ? (
              <p className="text-muted">{t("reports.noData")}</p>
            ) : (
              <ul>
                {report.byCategory.map((c) => {
                  const v = roundForDisplay(main === "USD" ? c.usd : c.khr, main, true);
                  const width = maxCategory > 0n ? Number((v * 100n) / maxCategory) : 0;
                  return (
                    <li key={c.categoryId} className="flex min-h-[42px] flex-col justify-center gap-0.5">
                      <div className="flex justify-between gap-3">
                        <span className="truncate">{categoryName(locale, c)}</span>
                        <span className="font-semibold whitespace-nowrap">{total(c.usd, c.khr)}</span>
                      </div>
                      <div className="h-1.5 rounded-[3px] bg-border">
                        <div className="h-1.5 rounded-[3px] bg-primary" style={{ width: `${width}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {kind === "month" && ai.enabled ? <AiSummary key={period} month={period} consented={ai.consented} /> : null}

          {dayRecords ? (
            <section>
              <h3 className="font-semibold">{t("reports.records")}</h3>
              <ul>
                {dayRecords.items.map((r) => (
                  <li key={r.id}>
                    <Link href={`/edit/${r.id}`} className="block">
                      <RecordRow record={r} locale={locale} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
