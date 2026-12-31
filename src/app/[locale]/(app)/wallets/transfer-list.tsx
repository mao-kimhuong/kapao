"use client";

import { ArrowRight, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState, useTransition } from "react";
import { Toast } from "@/components/toast";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Transfer } from "@/server/services/transfers";
import { removeTransfer, undoRemoveTransfer } from "../actions";

export function TransferList({ transfers }: { transfers: Transfer[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const [hidden, setHidden] = useState<string[]>([]);
  const [toast, setToast] = useState<{ message: string; undoId?: string } | null>(null);
  const [pending, start] = useTransition();
  const close = useCallback(() => setToast(null), []);
  const shown = transfers.filter((x) => !hidden.includes(x.id));

  if (shown.length === 0 && !toast) return <p className="text-muted">{t("wallets.noTransfers")}</p>;

  return (
    <>
      <ul>
        {shown.map((x) => (
          <li key={x.id} className="flex min-h-16 items-center gap-3 border-b border-border py-1.5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1 font-semibold">
                <span className="truncate">{x.fromWalletName}</span>
                <ArrowRight size={16} aria-hidden />
                <span className="truncate">{x.toWalletName}</span>
              </p>
              <p className="truncate text-sm leading-6 text-muted">
                {formatShortDate(locale, x.date)}
                {x.note ? ` · ${x.note}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="font-semibold whitespace-nowrap">{formatMoney(x.fromAmount, x.fromCurrency)}</p>
              {x.fromCurrency !== x.toCurrency ? (
                <p className="text-sm whitespace-nowrap text-muted">{formatMoney(x.toAmount, x.toCurrency)}</p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label={t("common.delete")}
              disabled={pending}
              className="flex h-12 w-10 items-center justify-center text-muted hover:text-danger"
              onClick={() =>
                start(async () => {
                  const result = await removeTransfer(x.id);
                  if (result.ok) {
                    setHidden((h) => [...h, x.id]);
                    setToast({ message: t("transfer.deleted"), undoId: x.id });
                  } else setToast({ message: t(`errors.${result.error}`) });
                })
              }
            >
              <Trash2 size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {toast ? (
        <Toast
          message={toast.message}
          action={toast.undoId ? t("common.undo") : undefined}
          onClose={close}
          onAction={() => {
            const id = toast.undoId;
            if (!id) return;
            setToast(null);
            start(async () => {
              const result = await undoRemoveTransfer(id);
              if (result.ok) setHidden((h) => h.filter((v) => v !== id));
              else setToast({ message: t(`errors.${result.error}`) });
            });
          }}
        />
      ) : null}
    </>
  );
}
