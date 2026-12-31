import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { getContext } from "@/server/context";
import { ServiceError } from "@/server/services/errors";
import { listInvites, listMembers } from "@/server/services/sharing";
import { getWallet } from "@/server/services/wallets";
import { SharingPanel } from "./sharing-panel";
import { WalletForm } from "../wallet-form";

export async function generateMetadata() {
  const t = await getTranslations("wallets");
  return { title: t("edit") };
}

export default async function EditWalletPage({ params }: PageProps<"/[locale]/wallets/[id]">) {
  const { id } = await params;
  const { userId } = await getContext();
  const t = await getTranslations();
  const wallet = await getWallet(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("wallets.edit")} closeHref="/wallets" closeLabel={t("common.close")} />
      <div className="rounded-[16px] bg-surface px-4 py-3">
        <p className="text-sm text-muted">{t("wallets.balance")}</p>
        <p className="text-xl font-bold">{formatMoney(wallet.balanceUsd, "USD")}</p>
        <p className="text-muted">{formatMoney(wallet.balanceKhr, "KHR")}</p>
        <Link href={`/history?wallet=${wallet.id}`} className="mt-1 inline-flex min-h-12 items-center font-semibold text-primary">
          {t("nav.history")}
        </Link>
      </div>
      <WalletForm wallet={wallet} />
      {wallet.archived ? null : (
        <SharingPanel
          walletId={wallet.id}
          members={await listMembers(userId, wallet.id)}
          invites={await listInvites(userId, wallet.id)}
        />
      )}
    </div>
  );
}
