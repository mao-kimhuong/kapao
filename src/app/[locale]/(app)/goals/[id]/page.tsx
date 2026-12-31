import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GoalProgress } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { ServiceError } from "@/server/services/errors";
import { getGoal, listGoalDeposits } from "@/server/services/goals";
import { GoalForm } from "../goal-form";
import { DepositForm, DepositList } from "./deposit-form";

export async function generateMetadata() {
  const t = await getTranslations("goals");
  return { title: t("title") };
}

export default async function GoalPage({ params }: PageProps<"/[locale]/goals/[id]">) {
  const { id } = await params;
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const goal = await getGoal(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const deposits = await listGoalDeposits(userId, id);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={goal.name} closeHref="/goals" closeLabel={t("common.close")} />
      <section className="rounded-[16px] bg-surface p-4">
        <GoalProgress goal={goal} locale={locale} />
      </section>
      <section className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
        <DepositForm goalId={goal.id} currency={goal.currency} today={todayIn(settings.timezone)} />
      </section>
      <section>
        <h2 className="text-lg font-semibold">{t("goals.deposits")}</h2>
        <DepositList deposits={deposits} currency={goal.currency} />
      </section>
      <details className="rounded-[16px] border border-border p-4">
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("goals.edit")}</summary>
        <GoalForm goal={goal} mainCurrency={settings.mainCurrency} />
      </details>
    </div>
  );
}
