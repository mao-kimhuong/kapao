"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import { formatMoney, SYMBOL, type Currency } from "@/lib/money";
import type { GoalDeposit } from "@/server/services/goals";
import { addGoalDepositAction, deleteGoalDepositAction } from "../../actions";

export function DepositForm({ goalId, currency, today }: { goalId: string; currency: Currency; today: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [kind, setKind] = useState<"deposit" | "withdraw">("deposit");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [key, setKey] = useState(0);
  return (
    <form
      key={key}
      className="flex flex-col gap-3"
      action={(form) =>
        start(async () => {
          setError(null);
          const result = await addGoalDepositAction(goalId, {
            kind,
            amount: form.get("amount"),
            date: form.get("date"),
            note: form.get("note"),
          });
          if (!result.ok) return setError(t(kind === "withdraw" && result.error === "invalid" ? "goals.withdrawTooMuch" : `errors.${result.error === "invalid" ? "amount" : result.error}`));
          setKey((k) => k + 1);
          router.refresh();
        })
      }
    >
      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface-raised p-1">
        {(["deposit", "withdraw"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`h-12 rounded-[10px] font-semibold ${kind === k ? "bg-primary text-on-primary" : "text-text"}`}
          >
            {t(`goals.${k}`)}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">
            {t("add.amount")} ({SYMBOL[currency]})
          </span>
          <input name="amount" required inputMode="decimal" className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">{t("add.date")}</span>
          <input type="date" name="date" required defaultValue={today} className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">{t("common.note")}</span>
          <input name="note" maxLength={200} className="field" />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {t(`goals.${kind}`)}
      </button>
    </form>
  );
}

export function DepositList({ deposits, currency }: { deposits: GoalDeposit[]; currency: Currency }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (deposits.length === 0) return <p className="text-muted">{t("goals.noDeposits")}</p>;
  return (
    <ul>
      {deposits.map((d) => (
        <li key={d.id} className="flex min-h-14 items-center gap-3 border-b border-border">
          <div className="min-w-0 flex-1">
            <p className="truncate">{d.note ?? t(`goals.${d.kind}`)}</p>
            <p className="text-sm text-muted">{formatShortDate(locale, d.date)}</p>
          </div>
          <span className={`font-semibold whitespace-nowrap ${d.kind === "deposit" ? "text-success" : ""}`}>
            {formatMoney(d.amount, currency, { sign: d.kind === "deposit" ? "plus" : "minus" })}
          </span>
          <button
            type="button"
            aria-label={t("common.delete")}
            disabled={pending}
            className="flex h-12 w-10 items-center justify-center text-muted hover:text-danger"
            onClick={() =>
              start(async () => {
                await deleteGoalDepositAction(d.id);
                router.refresh();
              })
            }
          >
            <Trash2 size={18} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
