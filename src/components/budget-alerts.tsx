import { TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatMoney, percentOf, subtract } from "@/lib/money";
import type { Budget } from "@/server/services/budgets";
import { categoryName } from "./category-icon";

/** Warnings for budgets at 80% or more. Renders nothing when all are fine. */
export async function BudgetAlerts({ budgets, locale }: { budgets: Budget[]; locale: string }) {
  const t = await getTranslations("budgets");
  const alerts = budgets.filter((b) => b.status !== "ok");
  if (alerts.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label={t("title")}>
      {alerts.map((b) => {
        const over = b.status === "over";
        const category = categoryName(locale, b);
        return (
          <li key={b.id}>
            <Link
              href={`/budgets?m=${b.month}`}
              className={`flex min-h-12 items-center gap-2 rounded-[10px] border px-3 py-2 ${over ? "border-danger text-danger" : "border-warning text-warning"}`}
            >
              <TriangleAlert size={20} aria-hidden className="flex-none" />
              <span>
                {over
                  ? t("alertOver", { category, amount: formatMoney(subtract(b.spent, b.amount), b.currency) })
                  : t("alertNear", { category, pct: percentOf(b.spent, b.amount) })}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
