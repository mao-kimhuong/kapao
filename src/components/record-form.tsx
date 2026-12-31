"use client";

import { Calendar, Delete, Sparkles, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteSharedRecordAction, removeTransaction, saveSharedRecord, saveTransaction } from "@/app/[locale]/(app)/actions";
import { Link, useRouter } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import { convert, formatMoney, formatTyped, otherCurrency, SYMBOL, type Currency } from "@/lib/money";
import { CategoryIcon, categoryName } from "./category-icon";
import { PageHeader } from "./page-header";

type Option = { id: string; nameEn: string; nameKm: string; icon: string; type: "income" | "expense" };

export type RecordFormProps = {
  id?: string;
  initial: {
    type: "income" | "expense";
    amount: string;
    currency: Currency;
    categoryId: string | null;
    walletId: string;
    note: string;
    date: string;
  };
  categories: Option[];
  wallets: { id: string; name: string }[];
  rate: string;
  today: string;
  /** Shown under the title, e.g. "check the AI draft" */
  notice?: string;
  /** Link to the AI helper, shown when AI is on */
  aiLink?: string;
  /** A record in someone's shared wallet: saved through the sharing permission check */
  sharedWalletId?: string;
};

const MAX_DIGITS = 9;

/** Keeps what the user types as a plain string, like "12300" or "5.5". */
function press(raw: string, key: string, currency: Currency): string {
  if (key === "del") return raw.length > 1 ? raw.slice(0, -1) : "0";
  if (key === ".") return currency === "KHR" || raw.includes(".") ? raw : `${raw}.`;
  if (raw.includes(".") && raw.split(".")[1].length >= 2) return raw;
  const next = raw === "0" ? (key === "000" ? "0" : key) : raw + key;
  return next.replace(".", "").length > MAX_DIGITS ? raw : next;
}

/** Trims a typed amount to what the server should parse ("5." becomes "5"). */
function typedValue(raw: string): string {
  return raw.endsWith(".") ? raw.slice(0, -1) : raw;
}

export function RecordForm({ id, initial, categories, wallets, rate, today, notice, aiLink, sharedWalletId }: RecordFormProps) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [type, setType] = useState(initial.type);
  const [currency, setCurrency] = useState<Currency>(initial.currency);
  const [raw, setRaw] = useState(initial.amount || "0");
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [walletId, setWalletId] = useState(initial.walletId);
  const [note, setNote] = useState(initial.note);
  const [date, setDate] = useState(initial.date);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // One id per form, so a double tap or a retry saves only once
  const clientId = useRef<string>(null);
  const dateInput = useRef<HTMLInputElement>(null);

  const backHref = sharedWalletId ? `/shared/${sharedWalletId}` : id ? "/history" : "/";
  const shown = categories.filter((c) => c.type === type);
  const chosen = categoryId && shown.some((c) => c.id === categoryId) ? categoryId : (shown[0]?.id ?? null);
  const other = otherCurrency(currency);
  const amount = typedValue(raw);
  const converted = formatMoney(convert(amount || "0", currency, other, rate), other, { converted: true });

  const key = (k: string) => setRaw((r) => press(r, k, currency));

  const save = () => {
    if (pending) return;
    if (!/[1-9]/.test(amount)) {
      setError(t("errors.amount"));
      return;
    }
    clientId.current ??= crypto.randomUUID();
    setError(null);
    start(async () => {
      const payload = { type, amount, currency, categoryId: chosen, walletId, note, date, clientId: clientId.current };
      const result = sharedWalletId
        ? await saveSharedRecord(sharedWalletId, payload, id)
        : await saveTransaction(payload, id);
      if (!result.ok) {
        setError(t(`errors.${result.error}`));
        return;
      }
      router.push(backHref);
    });
  };

  // The keyboard listener always calls the latest handlers
  const handlers = useRef({ key, save });
  useEffect(() => {
    handlers.current = { key, save };
  });

  // Typing on a keyboard works too, when no text field has focus
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
      const { key, save } = handlers.current;
      if (/^[0-9]$/.test(e.key)) key(e.key);
      else if (e.key === "." || e.key === ",") key(".");
      else if (e.key === "Backspace") key("del");
      else if (e.key === "Enter") save();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", currency === "KHR" ? "000" : ".", "0", "del"];
  const segment = (on: boolean) => (on ? "bg-primary text-on-primary" : "bg-transparent text-text");

  return (
    <div className="flex flex-1 flex-col gap-3">
      <PageHeader title={t(id ? "add.editTitle" : "add.title")} closeHref={backHref} closeLabel={t("common.close")}>
        {id ? (
          <button
            type="button"
            aria-label={t("common.delete")}
            className="-mr-3 flex h-12 w-12 items-center justify-center text-danger"
            onClick={() =>
              start(async () => {
                const result = sharedWalletId ? await deleteSharedRecordAction(sharedWalletId, id) : await removeTransaction(id);
                if (result.ok) router.push(sharedWalletId ? backHref : `/history?deleted=${id}`);
                else setError(t(`errors.${result.error}`));
              })
            }
          >
            <Trash2 size={22} aria-hidden />
          </button>
        ) : aiLink ? (
          <Link href="/assistant" aria-label={aiLink} title={aiLink} className="-mr-3 flex h-12 w-12 items-center justify-center text-primary">
            <Sparkles size={22} aria-hidden />
          </Link>
        ) : null}
      </PageHeader>
      {notice ? (
        <p role="status" className="rounded-[10px] bg-primary-soft px-3 py-2 text-sm font-semibold text-primary">
          {notice}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface p-1" role="group" aria-label={t("history.type")}>
        {(["expense", "income"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={type === k}
            onClick={() => setType(k)}
            className={`h-12 rounded-[10px] font-semibold ${segment(type === k)}`}
          >
            {t(`add.${k}`)}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0" aria-live="polite">
          <p className="sr-only">{t("add.amount")}</p>
          <p className={`truncate text-[40px] leading-12 font-bold ${type === "income" ? "text-success" : "text-text"}`}>
            {SYMBOL[currency]}
            {formatTyped(raw)}
          </p>
          <p className="text-muted">≈ {converted}</p>
        </div>
        <div className="flex flex-none overflow-hidden rounded-[10px] border border-border-strong">
          {(["KHR", "USD"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t(c === "KHR" ? "common.khr" : "common.usd")}
              aria-pressed={currency === c}
              onClick={() => {
                if (c !== currency) {
                  setCurrency(c);
                  setRaw("0");
                }
              }}
              className={`h-12 w-[52px] text-xl font-semibold ${segment(currency === c)}`}
            >
              {SYMBOL[c]}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="text-muted">{t("add.noCategories")}</p>
      ) : (
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={t("add.category")}>
          {shown.map((c) => {
            const on = c.id === chosen;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setCategoryId(c.id)}
                className={`flex h-[72px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] border-2 px-1 text-sm leading-6 font-medium ${
                  on ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface-raised text-text"
                }`}
              >
                <CategoryIcon name={c.icon} />
                <span className="max-w-full truncate">{categoryName(locale, c)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t("common.note")}
          placeholder={t("common.note")}
          className="field flex-1"
        />
        <div className="relative flex-none">
          <button
            type="button"
            className="btn btn-outline h-12 px-3 font-normal"
            onClick={() => {
              const input = dateInput.current;
              if (!input) return;
              try {
                input.showPicker();
              } catch {
                input.focus();
              }
            }}
          >
            <Calendar size={20} aria-hidden />
            {date === today ? t("common.today") : formatShortDate(locale, date)}
          </button>
          <input
            ref={dateInput}
            type="date"
            value={date}
            max="9999-12-31"
            aria-label={t("add.date")}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="pointer-events-none absolute inset-0 opacity-0"
            tabIndex={-1}
          />
        </div>
      </div>

      {wallets.length > 1 ? (
        <select
          value={walletId}
          onChange={(e) => setWalletId(e.target.value)}
          aria-label={t("add.wallet")}
          className="field"
        >
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      ) : null}

      <div className="grid min-h-[216px] flex-1 auto-rows-fr grid-cols-3 gap-1.5">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => key(k)}
            aria-label={k === "del" ? t("add.keyDelete") : k}
            className="flex min-h-12 items-center justify-center rounded-[10px] bg-surface text-2xl font-semibold text-text active:bg-border"
          >
            {k === "del" ? <Delete size={26} aria-hidden /> : k}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}

      <button type="button" onClick={save} disabled={pending} className="btn btn-primary h-14 flex-none text-lg">
        {pending ? t("common.saving") : t("common.save")}
      </button>
    </div>
  );
}
