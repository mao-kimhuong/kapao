import { Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { categoryName } from "@/components/category-icon";
import { PageHeader } from "@/components/page-header";
import { isValidDate } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { listTransactions, type TransactionFilters } from "@/server/services/transactions";
import { listWallets } from "@/server/services/wallets";
import { HistoryList } from "./history-list";

export async function generateMetadata() {
  const t = await getTranslations("history");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export default async function HistoryPage({ searchParams }: PageProps<"/[locale]/history">) {
  const { userId, locale } = await getContext();
  const t = await getTranslations();
  const params = await searchParams;

  // Bad values in the address are dropped, not errors
  const filters: TransactionFilters = {
    q: text(params.q)?.slice(0, 100),
    from: isValidDate(text(params.from) ?? "") ? text(params.from) : undefined,
    to: isValidDate(text(params.to) ?? "") ? text(params.to) : undefined,
    type: params.type === "income" || params.type === "expense" ? params.type : undefined,
    categoryId: UUID.test(text(params.category) ?? "") ? text(params.category) : undefined,
    walletId: UUID.test(text(params.wallet) ?? "") ? text(params.wallet) : undefined,
  };
  const filtered = Object.values(filters).some(Boolean);
  const deletedId = UUID.test(text(params.deleted) ?? "") ? text(params.deleted) : undefined;

  const [initial, categories, wallets] = await Promise.all([
    listTransactions(userId, filters),
    listCategories(userId, { includeArchived: true }),
    listWallets(userId, { includeArchived: true }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("history.title")} />

      <form className="flex flex-col gap-3" role="search">
        <div className="relative">
          <Search size={20} aria-hidden className="pointer-events-none absolute top-3.5 left-3 text-muted" />
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder={t("history.search")}
            aria-label={t("history.search")}
            maxLength={100}
            className="field pl-10"
          />
        </div>
        <details className="rounded-[10px] bg-surface px-3" open={filtered && !filters.q ? true : undefined}>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("history.filters")}</summary>
          <div className="grid grid-cols-1 gap-3 pb-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("history.from")}</span>
              <input type="date" name="from" defaultValue={filters.from} className="field" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("history.to")}</span>
              <input type="date" name="to" defaultValue={filters.to} className="field" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("history.type")}</span>
              <select name="type" defaultValue={filters.type ?? ""} className="field">
                <option value="">{t("history.allTypes")}</option>
                <option value="expense">{t("add.expense")}</option>
                <option value="income">{t("add.income")}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("history.category")}</span>
              <select name="category" defaultValue={filters.categoryId ?? ""} className="field">
                <option value="">{t("history.allCategories")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryName(locale, c)} ({t(`add.${c.type}`)})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-sm text-muted">{t("history.wallet")}</span>
              <select name="wallet" defaultValue={filters.walletId ?? ""} className="field">
                <option value="">{t("history.allWallets")}</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" className="btn btn-primary flex-1">
                {t("history.apply")}
              </button>
              <a href="?" className="btn btn-outline flex-1">
                {t("history.clear")}
              </a>
            </div>
          </div>
        </details>
      </form>

      <HistoryList
        key={JSON.stringify({ filters, deletedId })}
        initial={initial}
        filters={filters}
        filtered={filtered}
        deletedId={deletedId}
      />
    </div>
  );
}
