import { getTranslations } from "next-intl/server";
import { formatShortDate } from "@/lib/dates";
import { formatMoney, percentOf, toScaled } from "@/lib/money";
import type { Debt } from "@/server/services/debts";
import { Progress } from "./progress";

/** Remaining amount, due date (overdue in red) and a paid bar. */
export async function DebtStatus({ debt, locale, today }: { debt: Debt; locale: string; today: string }) {
  const t = await getTranslations("debts");
  const settled = toScaled(debt.remaining, 2) === 0n;
  const overdue = !settled && debt.dueDate !== null && debt.dueDate < today;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className={`text-lg font-semibold ${settled ? "text-success" : ""}`}>
          {settled ? t("settled") : t("remaining", { amount: formatMoney(debt.remaining, debt.currency) })}
        </span>
        {debt.dueDate && !settled ? (
          <span className={`text-sm font-semibold ${overdue ? "text-danger" : "text-muted"}`}>
            {t(overdue ? "overdue" : "dueOn", { date: formatShortDate(locale, debt.dueDate) })}
          </span>
        ) : null}
      </div>
      <Progress pct={percentOf(debt.paid, debt.amount)} status={settled ? "done" : overdue ? "over" : "ok"} />
      <p className="text-sm text-muted">
        {t("paidOf", { paid: formatMoney(debt.paid, debt.currency), amount: formatMoney(debt.amount, debt.currency) })}
      </p>
    </div>
  );
}
