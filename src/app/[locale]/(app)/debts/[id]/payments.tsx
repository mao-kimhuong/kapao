"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import { formatMoney, SYMBOL, type Currency } from "@/lib/money";
import type { DebtPayment } from "@/server/services/debts";
import { addDebtPaymentAction, deleteDebtPaymentAction } from "../../actions";

export function PaymentForm({
  debtId,
  currency,
  wallets,
  defaultWalletId,
  today,
  label,
}: {
  debtId: string;
  currency: Currency;
  wallets: { id: string; name: string }[];
  defaultWalletId: string;
  today: string;
  label: string;
}) {
  const t = useTranslations();
  const router = useRouter();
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
          const result = await addDebtPaymentAction(debtId, {
            amount: form.get("amount"),
            walletId: form.get("walletId"),
            date: form.get("date"),
            note: form.get("note"),
          });
          if (!result.ok) return setError(t(result.error === "invalid" ? "debts.tooMuch" : `errors.${result.error}`));
          setKey((k) => k + 1);
          router.refresh();
        })
      }
    >
      <h2 className="font-semibold">{label}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">
            {t("add.amount")} ({SYMBOL[currency]})
          </span>
          <input name="amount" required inputMode="decimal" className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">{t("add.wallet")}</span>
          <select name="walletId" defaultValue={defaultWalletId} className="field">
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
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
        {t("common.save")}
      </button>
    </form>
  );
}

export function PaymentList({ payments, currency }: { payments: DebtPayment[]; currency: Currency }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (payments.length === 0) return <p className="text-muted">{t("debts.noPayments")}</p>;
  return (
    <ul>
      {payments.map((p) => (
        <li key={p.id} className="flex min-h-14 items-center gap-3 border-b border-border">
          <div className="min-w-0 flex-1">
            <p className="truncate">{p.note ?? p.walletName}</p>
            <p className="text-sm text-muted">
              {formatShortDate(locale, p.date)}
              {p.note ? ` · ${p.walletName}` : ""}
            </p>
          </div>
          <span className="font-semibold whitespace-nowrap">{formatMoney(p.amount, currency)}</span>
          <button
            type="button"
            aria-label={t("common.delete")}
            disabled={pending}
            className="flex h-12 w-10 items-center justify-center text-muted hover:text-danger"
            onClick={() =>
              start(async () => {
                await deleteDebtPaymentAction(p.id);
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
