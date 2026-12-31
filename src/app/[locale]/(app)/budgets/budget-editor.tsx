"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { SYMBOL, type Currency } from "@/lib/money";
import { removeBudgetAction, saveBudget } from "../actions";

/** Add a budget (with a category choice) or change one (fixed category). */
export function BudgetEditor({
  month,
  mainCurrency,
  categories,
  budget,
}: {
  month: string;
  mainCurrency: Currency;
  categories?: { id: string; name: string }[];
  budget?: { id: string; categoryId: string; amount: string; currency: Currency };
}) {
  const t = useTranslations();
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>(budget?.currency ?? mainCurrency);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={(form) =>
        start(async () => {
          setError(null);
          const result = await saveBudget({
            categoryId: budget?.categoryId ?? form.get("categoryId"),
            month,
            amount: form.get("amount"),
            currency,
          });
          if (!result.ok) return setError(t(`errors.${result.error === "invalid" ? "amount" : result.error}`));
          router.refresh();
        })
      }
    >
      {categories ? (
        <label className="flex min-w-40 flex-1 flex-col gap-1">
          <span className="text-sm text-muted">{t("budgets.category")}</span>
          <select name="categoryId" className="field" required>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="flex min-w-28 flex-1 flex-col gap-1">
        <span className="text-sm text-muted">{t("budgets.limit")}</span>
        <input
          name="amount"
          required
          inputMode="decimal"
          defaultValue={budget ? budget.amount.replace(/\.00$/, "") : ""}
          className="field"
        />
      </label>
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
      <button type="submit" disabled={pending} className="btn btn-primary">
        {budget ? t("common.save") : t("budgets.add")}
      </button>
      {budget ? (
        <button
          type="button"
          disabled={pending}
          aria-label={t("common.remove")}
          className="btn btn-outline text-danger"
          onClick={() =>
            start(async () => {
              const result = await removeBudgetAction(budget.id);
              if (!result.ok) return setError(t(`errors.${result.error}`));
              router.refresh();
            })
          }
        >
          <Trash2 size={18} aria-hidden />
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="w-full text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
