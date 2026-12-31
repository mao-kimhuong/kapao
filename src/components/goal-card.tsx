import { getTranslations } from "next-intl/server";
import { formatShortDate } from "@/lib/dates";
import { formatMoney, percentOf, subtract, toScaled } from "@/lib/money";
import type { Goal } from "@/server/services/goals";
import { Progress } from "./progress";

export async function GoalProgress({ goal, locale }: { goal: Goal; locale: string }) {
  const t = await getTranslations("goals");
  const pct = percentOf(goal.saved, goal.target);
  const remaining = subtract(goal.target, goal.saved);
  const done = toScaled(remaining, 2) <= 0n;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-semibold">
          {t("savedOf", { saved: formatMoney(goal.saved, goal.currency), target: formatMoney(goal.target, goal.currency) })}
        </span>
        <span className={`text-sm font-semibold ${done ? "text-success" : "text-muted"}`}>{done ? t("done") : `${pct}%`}</span>
      </div>
      <Progress pct={pct} status={done ? "done" : "ok"} />
      <p className="text-sm text-muted">
        {done ? null : t("left", { amount: formatMoney(remaining, goal.currency) })}
        {!done && goal.deadline ? " · " : null}
        {goal.deadline ? t("by", { date: formatShortDate(locale, goal.deadline) }) : null}
      </p>
    </div>
  );
}
