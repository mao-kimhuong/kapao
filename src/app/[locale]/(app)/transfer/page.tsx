import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listWallets } from "@/server/services/wallets";
import { TransferForm } from "./transfer-form";

export async function generateMetadata() {
  const t = await getTranslations("transfer");
  return { title: t("title") };
}

export default async function TransferPage() {
  const { userId, settings } = await getContext();
  const t = await getTranslations();
  const wallets = await listWallets(userId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("transfer.title")} closeHref="/wallets" closeLabel={t("common.close")} />
      <TransferForm wallets={wallets.map((w) => ({ id: w.id, name: w.name }))} today={todayIn(settings.timezone)} />
    </div>
  );
}
