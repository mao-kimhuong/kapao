import { ChevronRight, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CategoryIcon, categoryName } from "@/components/category-icon";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getContext } from "@/server/context";
import { listRecurring } from "@/server/services/recurring";

export async function generateMetadata() {
  const t = await getTranslations("recurring");
  return { title: t("title") };
}

export default async function RecurringPage() {
  const { userId, locale } = await getContext();
  const t = await getTranslations();
  const rules = await listRecurring(userId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("recurring.title")} />
      <p className="text-muted">{t("recurring.intro")}</p>
      <Link href="/recurring/new" className="btn btn-outline self-start">
        <Plus size={20} aria-hidden />
        {t("recurring.add")}
      </Link>
      {rules.length === 0 ? (
        <EmptyState title={t("recurring.empty")} />
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((r) => {
            const category = categoryName(locale, { nameEn: r.categoryNameEn, nameKm: r.categoryNameKm });
            const state = r.ended ? t("recurring.ended") : r.paused ? t("recurring.paused") : t("recurring.next", { date: formatShortDate(locale, r.nextDate) });
            return (
              <li key={r.id}>
                <Link href={`/recurring/${r.id}`} className="flex min-h-16 items-center gap-3 rounded-[16px] bg-surface px-4 py-3">
                  <CategoryIcon name={r.categoryIcon} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{r.note ?? category}</p>
                    <p className="truncate text-sm text-muted">
                      {t(`recurring.${r.frequency}`)} · {state}
                    </p>
                  </div>
                  <span className={`font-semibold whitespace-nowrap ${r.type === "income" ? "text-success" : ""}`}>
                    {formatMoney(r.amount, r.currency, { sign: r.type === "income" ? "plus" : "minus" })}
                  </span>
                  <ChevronRight size={20} aria-hidden className="text-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
