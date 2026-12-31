"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { SYMBOL, toInputAmount, type Currency } from "@/lib/money";
import type { Debt } from "@/server/services/debts";
import { deleteDebtAction, saveDebt } from "../actions";

export function DebtForm({
  debt,
  wallets,
  today,
  mainCurrency,
}: {
  debt?: Debt;
  wallets: { id: string; name: string }[];
  today: string;
  mainCurrency: Currency;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [direction, setDirection] = useState(debt?.direction ?? "owed_to_me");
  const [currency, setCurrency] = useState<Currency>(debt?.currency ?? mainCurrency);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-4"
      action={(form) =>
        start(async () => {
          setError(null);
          const result = await saveDebt(
            {
              direction,
              person: form.get("person"),
              amount: form.get("amount"),
              currency,
              walletId: form.get("walletId"),
              date: form.get("date"),
              dueDate: form.get("dueDate"),
              note: form.get("note"),
            },
            debt?.id,
          );
          if (!result.ok) return setError(t(`errors.${result.error === "invalid" ? "amount" : result.error}`));
          router.push(`/debts/${result.data.id}`);
          router.refresh();
        })
      }
    >
      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface p-1">
        {(["owed_to_me", "i_owe"] as const).map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={direction === d}
            onClick={() => setDirection(d)}
            className={`min-h-12 rounded-[10px] px-1 font-semibold ${direction === d ? "bg-primary text-on-primary" : "text-text"}`}
          >
            {t(d === "owed_to_me" ? "debts.owedToMe" : "debts.iOwe")}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-sm text-muted">{t(direction === "owed_to_me" ? "debts.owedToMeHelp" : "debts.iOweHelp")}</p>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("debts.person")}</span>
        <input name="person" required maxLength={60} defaultValue={debt?.person} className="field" />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("add.amount")}</span>
        <div className="flex gap-2">
          <input
            name="amount"
            required
            inputMode="decimal"
            defaultValue={debt ? toInputAmount(debt.amount, debt.currency) : ""}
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
        <span className="font-semibold">{t("add.wallet")}</span>
        <select name="walletId" defaultValue={debt?.walletId} className="field">
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("debts.date")}</span>
          <input type="date" name="date" required defaultValue={debt?.date ?? today} className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">
            {t("debts.due")} <span className="font-normal text-muted">({t("common.optional")})</span>
          </span>
          <input type="date" name="dueDate" defaultValue={debt?.dueDate ?? ""} className="field" />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("common.note")}</span>
        <input name="note" maxLength={200} defaultValue={debt?.note ?? ""} className="field" />
      </label>

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? t("common.saving") : t("common.save")}
      </button>

      {debt ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <p className="text-sm text-muted">{t("debts.deleteHelp")}</p>
          <button
            type="button"
            disabled={pending}
            className="btn btn-outline self-start text-danger"
            onClick={() =>
              start(async () => {
                const result = await deleteDebtAction(debt.id);
                if (!result.ok) return setError(t(`errors.${result.error}`));
                router.push("/debts");
              })
            }
          >
            {t("common.delete")}
          </button>
        </div>
      ) : null}
    </form>
  );
}
