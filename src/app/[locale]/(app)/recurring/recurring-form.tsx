"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { categoryName } from "@/components/category-icon";
import { useRouter } from "@/i18n/navigation";
import { SYMBOL, toInputAmount, type Currency } from "@/lib/money";
import { deleteRecurringAction, pauseRecurring, saveRecurring } from "../actions";

type Option = { id: string; nameEn: string; nameKm: string; type: "income" | "expense" };

type Props = {
  rule?: {
    id: string;
    type: "income" | "expense";
    amount: string;
    currency: Currency;
    walletId: string;
    categoryId: string;
    note: string | null;
    frequency: "weekly" | "monthly" | "yearly";
    startDate: string;
    endDate: string | null;
    paused: boolean;
  };
  categories: Option[];
  wallets: { id: string; name: string }[];
  today: string;
  mainCurrency: Currency;
};

export function RecurringForm({ rule, categories, wallets, today, mainCurrency }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [type, setType] = useState(rule?.type ?? "expense");
  const [currency, setCurrency] = useState<Currency>(rule?.currency ?? mainCurrency);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = categories.filter((c) => c.type === type);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) return setError(t(`errors.${(result.error ?? "generic") as "generic"}`));
      router.push("/recurring");
    });

  return (
    <form
      className="flex flex-col gap-4"
      action={(form) =>
        act(() =>
          saveRecurring(
            {
              type,
              amount: form.get("amount"),
              currency,
              categoryId: form.get("categoryId"),
              walletId: form.get("walletId"),
              note: form.get("note"),
              frequency: form.get("frequency"),
              startDate: form.get("startDate"),
              endDate: form.get("endDate"),
            },
            rule?.id,
          ),
        )
      }
    >
      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface p-1">
        {(["expense", "income"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={type === k}
            onClick={() => setType(k)}
            className={`h-12 rounded-[10px] font-semibold ${type === k ? "bg-primary text-on-primary" : "text-text"}`}
          >
            {t(`add.${k}`)}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("add.amount")}</span>
        <div className="flex gap-2">
          <input
            name="amount"
            required
            inputMode="decimal"
            defaultValue={rule ? toInputAmount(rule.amount, rule.currency) : ""}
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

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("add.category")}</span>
          <select key={type} name="categoryId" defaultValue={rule?.type === type ? rule.categoryId : undefined} className="field">
            {shown.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryName(locale, c)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("add.wallet")}</span>
          <select name="walletId" defaultValue={rule?.walletId} className="field">
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("common.note")}</span>
        <input name="note" maxLength={200} defaultValue={rule?.note ?? ""} className="field" />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("recurring.frequency")}</span>
        <select name="frequency" defaultValue={rule?.frequency ?? "monthly"} className="field">
          {(["weekly", "monthly", "yearly"] as const).map((f) => (
            <option key={f} value={f}>
              {t(`recurring.${f}`)}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("recurring.start")}</span>
          <input type="date" name="startDate" required defaultValue={rule?.startDate ?? today} className="field" />
          <span className="text-sm text-muted">{t("recurring.lastDayHint")}</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">
            {t("recurring.end")} <span className="font-normal text-muted">({t("common.optional")})</span>
          </span>
          <input type="date" name="endDate" defaultValue={rule?.endDate ?? ""} className="field" />
          <span className="text-sm text-muted">{t("recurring.endHint")}</span>
        </label>
      </div>

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? t("common.saving") : t("common.save")}
      </button>

      {rule ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <button type="button" disabled={pending} className="btn btn-outline" onClick={() => act(() => pauseRecurring(rule.id, !rule.paused))}>
            {rule.paused ? t("recurring.resume") : t("recurring.pause")}
          </button>
          <button type="button" disabled={pending} className="btn btn-outline text-danger" onClick={() => act(() => deleteRecurringAction(rule.id))}>
            {t("common.delete")}
          </button>
        </div>
      ) : null}
    </form>
  );
}
