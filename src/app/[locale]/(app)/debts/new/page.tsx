import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listWallets } from "@/server/services/wallets";
import { DebtForm } from "../debt-form";

export async function generateMetadata() {
  const t = await getTranslations("debts");
  return { title: t("add") };
}

export default async function NewDebtPage() {
  const { userId, settings } = await getContext();
  const t = await getTranslations();
  const wallets = await listWallets(userId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("debts.add")} closeHref="/debts" closeLabel={t("common.close")} />
      <DebtForm wallets={wallets} today={todayIn(settings.timezone)} mainCurrency={settings.mainCurrency} />
    </div>
  );
}
