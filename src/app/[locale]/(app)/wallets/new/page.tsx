import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { getContext } from "@/server/context";
import { WalletForm } from "../wallet-form";

export async function generateMetadata() {
  const t = await getTranslations("wallets");
  return { title: t("add") };
}

export default async function NewWalletPage() {
  await getContext();
  const t = await getTranslations();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("wallets.add")} closeHref="/wallets" closeLabel={t("common.close")} />
      <WalletForm />
    </div>
  );
}
