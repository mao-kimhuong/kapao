import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { GoalProgress } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { getContext } from "@/server/context";
import { listGoals } from "@/server/services/goals";
import { GoalForm } from "./goal-form";

export async function generateMetadata() {
  const t = await getTranslations("goals");
  return { title: t("title") };
}

export default async function GoalsPage() {
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const goals = await listGoals(userId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("goals.title")} />
      <p className="text-muted">{t("goals.intro")}</p>
      {goals.length === 0 ? (
        <EmptyState title={t("goals.empty")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {goals.map((g) => (
            <li key={g.id}>
              <Link href={`/goals/${g.id}`} className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
                <span className="font-semibold">{g.name}</span>
                <GoalProgress goal={g} locale={locale} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section className="flex flex-col gap-2 rounded-[16px] border border-border p-4">
        <h2 className="font-semibold">{t("goals.add")}</h2>
        <GoalForm mainCurrency={settings.mainCurrency} />
      </section>
    </div>
  );
}
