"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { SYMBOL, type Currency } from "@/lib/money";
import { saveTransfer } from "../actions";

type Wallet = { id: string; name: string };

function CurrencyToggle({ name, value, onChange }: { name: string; value: Currency; onChange: (c: Currency) => void }) {
  const t = useTranslations("common");
  return (
    <div className="flex flex-none overflow-hidden rounded-[10px] border border-border-strong" role="group">
      {(["KHR", "USD"] as const).map((c) => (
        <button
          key={c}
          type="button"
          name={name}
          aria-label={t(c === "KHR" ? "khr" : "usd")}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={`h-12 w-[52px] text-xl font-semibold ${value === c ? "bg-primary text-on-primary" : "text-text"}`}
        >
          {SYMBOL[c]}
        </button>
      ))}
    </div>
  );
}

export function TransferForm({ wallets, today }: { wallets: Wallet[]; today: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [fromWalletId, setFrom] = useState(wallets[0]?.id ?? "");
  const [toWalletId, setTo] = useState(wallets[1]?.id ?? wallets[0]?.id ?? "");
  const [fromCurrency, setFromCurrency] = useState<Currency>("USD");
  const [toCurrency, setToCurrency] = useState<Currency>(wallets.length > 1 ? "USD" : "KHR");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const clientId = useRef<string>(null);
  const same = fromCurrency === toCurrency;

  function submit(form: FormData) {
    clientId.current ??= crypto.randomUUID();
    setError(null);
    start(async () => {
      const result = await saveTransfer({
        fromWalletId,
        fromCurrency,
        fromAmount: form.get("fromAmount"),
        toWalletId,
        toCurrency,
        toAmount: same ? undefined : form.get("toAmount"),
        date: form.get("date"),
        note: form.get("note"),
        clientId: clientId.current,
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      router.push("/wallets");
    });
  }

  const walletSelect = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)} className="field">
        {wallets.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form action={submit} className="flex flex-col gap-4">
      <p className="text-muted">{t("transfer.intro")}</p>
      {wallets.length < 2 ? <p className="text-sm text-muted">{t("transfer.needTwo")}</p> : null}

      {walletSelect(t("transfer.from"), fromWalletId, setFrom)}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("transfer.amountOut")}</span>
        <div className="flex gap-2">
          <input name="fromAmount" required inputMode="decimal" className="field flex-1" />
          <CurrencyToggle name="fromCurrency" value={fromCurrency} onChange={setFromCurrency} />
        </div>
      </label>

      {walletSelect(t("transfer.to"), toWalletId, setTo)}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("transfer.amountIn")}</span>
        <div className="flex gap-2">
          <input
            name="toAmount"
            inputMode="decimal"
            required={!same}
            disabled={same}
            placeholder={same ? t("transfer.amountInHint") : undefined}
            className="field flex-1 disabled:opacity-60"
          />
          <CurrencyToggle name="toCurrency" value={toCurrency} onChange={setToCurrency} />
        </div>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("add.date")}</span>
          <input type="date" name="date" required defaultValue={today} className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("common.note")}</span>
          <input name="note" maxLength={200} className="field" />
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
    </form>
  );
}
