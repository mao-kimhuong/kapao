import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BudgetAlerts } from "@/components/budget-alerts";
import { EmptyState } from "@/components/empty-state";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { RecordRow } from "@/components/record-row";
import { Link } from "@/i18n/navigation";
import { formatLongDate, monthName, periodRange, todayIn } from "@/lib/dates";
import { formatMoney, otherCurrency } from "@/lib/money";
import { getContext } from "@/server/context";
import { listBudgets } from "@/server/services/budgets";
import { totals } from "@/server/services/reports";
import { listTransactions } from "@/server/services/transactions";

export default async function HomePage() {
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const today = todayIn(settings.timezone);
  const month = periodRange("month", today.slice(0, 7));
  const [day, monthTotals, records, budgets] = await Promise.all([
    totals(userId, today, today),
    totals(userId, month.from, month.to),
    listTransactions(userId, { from: today, to: today, limit: 50 }),
    listBudgets(userId, today.slice(0, 7)),
  ]);

  const main = settings.mainCurrency;
  const other = otherCurrency(main);
  const pick = (usd: string, khr: string, currency: typeof main) => (currency === "USD" ? usd : khr);
  const show = (usd: string, khr: string, currency = main, sign: "auto" | "plus" | "minus" = "auto") =>
    formatMoney(pick(usd, khr, currency), currency, { sign, converted: true });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between lg:hidden">
        <div className="flex items-center gap-2">
          <Logo />
          <span className="text-2xl leading-9 font-bold">{t("common.brand")}</span>
        </div>
        <LanguageSwitch persist />
      </div>

      {/* The balance card with the bag flap and clasp */}
      <section className="relative overflow-hidden rounded-[16px] bg-card text-card-text">
        <svg viewBox="0 0 358 62" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[62px] w-full" aria-hidden>
          <path d="M0 0h358v22Q179 82 0 22z" fill="var(--card-flap)" />
        </svg>
        <svg width="12" height="12" viewBox="0 0 12 12" className="absolute top-[44px] left-1/2 -translate-x-1/2" aria-hidden>
          <circle cx="6" cy="6" r="6" fill="#ffffff" />
        </svg>
        <div className="relative px-5 pt-2 pb-4">
          <p className="text-center text-sm leading-6">{formatLongDate(locale, today)}</p>
          <p className="mt-8">{t("home.left")}</p>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-[40px] leading-12 font-bold">{show(day.netUsd, day.netKhr)}</p>
            <p className="text-card-muted">{show(day.netUsd, day.netKhr, other)}</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-4 border-t border-card-line pt-3">
            <div>
              <p className="text-sm leading-6 text-card-muted">{t("home.income")}</p>
              <p className="text-lg leading-7 font-semibold">{show(day.incomeUsd, day.incomeKhr, main, "plus")}</p>
            </div>
            <div>
              <p className="text-sm leading-6 text-card-muted">{t("home.spent")}</p>
              <p className="text-lg leading-7 font-semibold">{show(day.expenseUsd, day.expenseKhr, main, "minus")}</p>
            </div>
          </div>
        </div>
      </section>

      <BudgetAlerts budgets={budgets} locale={locale} />

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg leading-8 font-semibold">{t("home.records")}</h2>
          {records.items.length > 0 ? (
            <Link href="/history" className="min-h-12 content-center font-semibold text-primary">
              {t("home.seeAll")}
            </Link>
          ) : null}
        </div>
        {records.items.length === 0 ? (
          <EmptyState title={t("home.emptyTitle")} body={t("home.emptyBody")} />
        ) : (
          <ul>
            {records.items.map((r) => (
              <li key={r.id}>
                <Link href={`/edit/${r.id}`} className="block">
                  <RecordRow record={r} locale={locale} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Link
        href={`/reports?view=month&p=${today.slice(0, 7)}`}
        className="flex min-h-14 items-center justify-between gap-3 rounded-[16px] bg-surface px-4 py-2"
      >
        <span>{t("home.savedIn", { month: monthName(locale, Number(today.slice(5, 7))) })}</span>
        <span className="flex items-center gap-1">
          <span className={`text-lg font-semibold ${monthTotals.netUsd.startsWith("-") ? "text-text" : "text-success"}`}>
            {show(monthTotals.netUsd, monthTotals.netKhr)}
          </span>
          <ChevronRight size={20} aria-hidden className="text-muted" />
        </span>
      </Link>
    </div>
  );
}
