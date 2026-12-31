import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CategoryIcon, categoryName } from "@/components/category-icon";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Progress } from "@/components/progress";
import { Link } from "@/i18n/navigation";
import { formatPeriod, isValidPeriod, monthName, shiftPeriod, todayIn } from "@/lib/dates";
import { formatMoney, percentOf, subtract } from "@/lib/money";
import { getContext } from "@/server/context";
import { listBudgets } from "@/server/services/budgets";
import { listCategories } from "@/server/services/categories";
import { BudgetEditor } from "./budget-editor";
import { CopyBudgetsButton } from "./copy-button";

export async function generateMetadata() {
  const t = await getTranslations("budgets");
  return { title: t("title") };
}

export default async function BudgetsPage({ searchParams }: PageProps<"/[locale]/budgets">) {
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidPeriod("month", m) ? m : todayIn(settings.timezone).slice(0, 7);
  const prev = shiftPeriod("month", month, -1);
  const [budgets, previous, categories] = await Promise.all([
    listBudgets(userId, month),
    listBudgets(userId, prev),
    listCategories(userId, { type: "expense" }),
  ]);
  const free = categories.filter((c) => !budgets.some((b) => b.categoryId === c.id));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("budgets.title")} />
      <p className="text-muted">{t("budgets.intro")}</p>

      <div className="flex items-center justify-between">
        <Link href={`/budgets?m=${prev}`} aria-label={t("reports.previous")} className="-ml-3 flex h-12 w-12 items-center justify-center text-primary">
          <ChevronLeft size={24} aria-hidden />
        </Link>
        <h2 className="text-xl font-semibold">{formatPeriod(locale, "month", month)}</h2>
        <Link href={`/budgets?m=${shiftPeriod("month", month, 1)}`} aria-label={t("reports.next")} className="-mr-3 flex h-12 w-12 items-center justify-center text-primary">
          <ChevronRight size={24} aria-hidden />
        </Link>
      </div>

      {budgets.length === 0 ? (
        <EmptyState title={t("budgets.empty")}>
          {previous.length > 0 ? (
            <CopyBudgetsButton from={prev} to={month} label={t("budgets.copyFrom", { month: monthName(locale, Number(prev.slice(5, 7))) })} />
          ) : null}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgets.map((b) => {
            const pct = percentOf(b.spent, b.amount);
            return (
              <li key={b.id} className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
                <div className="flex items-center gap-3">
                  <CategoryIcon name={b.icon} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{categoryName(locale, b)}</span>
                  <span
                    className={`text-sm font-semibold ${b.status === "over" ? "text-danger" : b.status === "near" ? "text-warning" : "text-muted"}`}
                  >
                    {b.status === "over"
                      ? t("budgets.over", { amount: formatMoney(subtract(b.spent, b.amount), b.currency) })
                      : t("budgets.used", { pct })}
                  </span>
                </div>
                <Progress pct={pct} status={b.status} />
                <p className="text-sm text-muted">
                  {t("budgets.spentOf", {
                    spent: formatMoney(b.spent, b.currency, { converted: true }),
                    limit: formatMoney(b.amount, b.currency),
                  })}
                </p>
                <details>
                  <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-primary">
                    {t("common.edit")}
                  </summary>
                  <BudgetEditor month={month} mainCurrency={settings.mainCurrency} budget={b} />
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <section className="flex flex-col gap-2 rounded-[16px] border border-border p-4">
        <h2 className="font-semibold">{t("budgets.add")}</h2>
        {free.length > 0 ? (
          <BudgetEditor
            key={budgets.length}
            month={month}
            mainCurrency={settings.mainCurrency}
            categories={free.map((c) => ({ id: c.id, name: categoryName(locale, c) }))}
          />
        ) : (
          <p className="text-muted">{t("budgets.allSet")}</p>
        )}
      </section>
    </div>
  );
}
