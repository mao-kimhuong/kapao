import { convert, formatMoney, otherCurrency, type Currency } from "@/lib/money";
import { CategoryIcon, categoryName } from "./category-icon";

export type RecordRowData = {
  type: "income" | "expense";
  amount: string;
  currency: Currency;
  khrPerUsd: string;
  note: string | null;
  categoryNameEn: string;
  categoryNameKm: string;
  categoryIcon: string;
  walletName: string;
};

/** One record: original currency first, the converted amount smaller below. */
export function RecordRow({ record, locale, extra }: { record: RecordRowData; locale: string; extra?: React.ReactNode }) {
  const income = record.type === "income";
  const category = categoryName(locale, { nameEn: record.categoryNameEn, nameKm: record.categoryNameKm });
  const other = otherCurrency(record.currency);
  const alt = convert(record.amount, record.currency, other, record.khrPerUsd);
  return (
    <div className="flex min-h-16 items-center gap-3 border-b border-border py-1.5">
      <div className="flex h-10 w-10 flex-none items-center justify-center rounded-[10px] bg-surface text-text">
        <CategoryIcon name={record.categoryIcon} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{record.note ?? category}</div>
        <div className="truncate text-sm leading-6 text-muted">
          {record.note ? `${category} · ${record.walletName}` : record.walletName}
        </div>
      </div>
      <div className="text-right">
        <div className={`text-lg leading-[26px] font-semibold whitespace-nowrap ${income ? "text-success" : "text-text"}`}>
          {formatMoney(record.amount, record.currency, { sign: income ? "plus" : "minus" })}
        </div>
        <div className="text-sm leading-6 whitespace-nowrap text-muted">{formatMoney(alt, other, { converted: true })}</div>
      </div>
      {extra}
    </div>
  );
}
