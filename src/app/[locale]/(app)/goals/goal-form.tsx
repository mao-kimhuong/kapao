"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { SYMBOL, toInputAmount, type Currency } from "@/lib/money";
import { deleteGoalAction, saveGoal } from "../actions";

export function GoalForm({
  goal,
  mainCurrency,
}: {
  goal?: { id: string; name: string; target: string; currency: Currency; deadline: string | null };
  mainCurrency: Currency;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>(goal?.currency ?? mainCurrency);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      action={(form) =>
        start(async () => {
          setError(null);
          const result = await saveGoal(
            { name: form.get("name"), target: form.get("target"), currency, deadline: form.get("deadline") },
            goal?.id,
          );
          if (!result.ok) return setError(t(`errors.${result.error}`));
          router.push(goal ? `/goals/${goal.id}` : `/goals/${result.data.id}`);
          router.refresh();
        })
      }
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("goals.name")}</span>
        <input name="name" required maxLength={60} defaultValue={goal?.name} className="field" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("goals.target")}</span>
          <div className="flex gap-2">
            <input
              name="target"
              required
              inputMode="decimal"
              defaultValue={goal ? toInputAmount(goal.target, goal.currency) : ""}
              className="field flex-1"
            />
            <div className="flex overflow-hidden rounded-[10px] border border-border-strong" role="group">
              {(["KHR", "USD"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={t(c === "KHR" ? "common.khr" : "common.usd")}
                  aria-pressed={currency === c}
                  onClick={() => setCurrency(c)}
                  className={`h-12 w-12 text-lg font-semibold ${currency === c ? "bg-primary text-on-primary" : "text-text"}`}
                >
                  {SYMBOL[c]}
                </button>
              ))}
            </div>
          </div>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">
            {t("goals.deadline")} <span className="font-normal text-muted">({t("common.optional")})</span>
          </span>
          <input type="date" name="deadline" defaultValue={goal?.deadline ?? ""} className="field" />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {goal ? t("common.save") : t("goals.add")}
        </button>
        {goal ? (
          <button
            type="button"
            disabled={pending}
            className="btn btn-outline text-danger"
            onClick={() =>
              start(async () => {
                const result = await deleteGoalAction(goal.id);
                if (!result.ok) return setError(t(`errors.${result.error}`));
                router.push("/goals");
              })
            }
          >
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
