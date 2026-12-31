import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { DebtStatus } from "@/components/debt-summary";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { todayIn } from "@/lib/dates";
import { formatMoney, fromScaled, toScaled } from "@/lib/money";
import { getContext } from "@/server/context";
import { listDebts, type Debt } from "@/server/services/debts";

export async function generateMetadata() {
  const t = await getTranslations("debts");
  return { title: t("title") };
}

/** Totals of what is still open, per currency (display only; each debt is exact). */
function openTotal(debts: Debt[], currency: "USD" | "KHR"): string {
  const sum = debts.filter((d) => d.currency === currency).reduce((s, d) => s + toScaled(d.remaining, 2), 0n);
  return fromScaled(sum, 2);
}

export default async function DebtsPage() {
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const debts = await listDebts(userId);
  const today = todayIn(settings.timezone);
  const sides = [
    { key: "owed_to_me" as const, label: t("debts.totalOwedToMe") },
    { key: "i_owe" as const, label: t("debts.totalIOwe") },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("debts.title")} />
      <p className="text-muted">{t("debts.intro")}</p>
      <Link href="/debts/new" className="btn btn-outline self-start">
        <Plus size={20} aria-hidden />
        {t("debts.add")}
      </Link>

      {debts.length === 0 ? (
        <EmptyState title={t("debts.empty")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {sides.map((s) => {
              const mine = debts.filter((d) => d.direction === s.key);
              return (
                <div key={s.key} className="rounded-[16px] bg-surface p-3">
                  <p className="text-sm text-muted">{s.label}</p>
                  <p className="font-bold">{formatMoney(openTotal(mine, "USD"), "USD")}</p>
                  <p className="font-bold">{formatMoney(openTotal(mine, "KHR"), "KHR")}</p>
                </div>
              );
            })}
          </div>
          {sides.map((s) => {
            const mine = debts.filter((d) => d.direction === s.key);
            if (mine.length === 0) return null;
            return (
              <section key={s.key} className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">{s.label}</h2>
                <ul className="flex flex-col gap-2">
                  {mine.map((d) => (
                    <li key={d.id}>
                      <Link href={`/debts/${d.id}`} className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
                        <span className="font-semibold">{d.person}</span>
                        <DebtStatus debt={d} locale={locale} today={today} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
