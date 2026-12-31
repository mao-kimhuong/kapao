import { ArrowLeftRight, ChevronRight, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { getContext } from "@/server/context";
import { listSharedWithMe } from "@/server/services/sharing";
import { listTransfers } from "@/server/services/transfers";
import { listWallets } from "@/server/services/wallets";
import { TransferList } from "./transfer-list";

export async function generateMetadata() {
  const t = await getTranslations("wallets");
  return { title: t("title") };
}

export default async function WalletsPage() {
  const { userId } = await getContext();
  const t = await getTranslations();
  const [wallets, transfers, sharedWithMe] = await Promise.all([
    listWallets(userId, { includeArchived: true }),
    listTransfers(userId, { limit: 20 }),
    listSharedWithMe(userId),
  ]);
  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);

  const card = (w: (typeof wallets)[number]) => (
    <li key={w.id}>
      <Link href={`/wallets/${w.id}`} className="flex min-h-16 items-center gap-3 rounded-[16px] bg-surface px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{w.name}</p>
          <p className="text-sm leading-6 text-muted">{t(`wallets.${w.kind}`)}</p>
        </div>
        <div className="text-right">
          {/* One wallet holds both currencies, like a real wallet */}
          <p className="text-lg leading-7 font-semibold whitespace-nowrap">{formatMoney(w.balanceUsd, "USD")}</p>
          <p className="whitespace-nowrap text-muted">{formatMoney(w.balanceKhr, "KHR")}</p>
        </div>
        <ChevronRight size={20} aria-hidden className="text-muted" />
      </Link>
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("wallets.title")} />
      <div className="grid grid-cols-2 gap-2">
        <Link href="/wallets/new" className="btn btn-outline">
          <Plus size={20} aria-hidden />
          {t("wallets.add")}
        </Link>
        <Link href="/transfer" className="btn btn-outline">
          <ArrowLeftRight size={20} aria-hidden />
          {t("wallets.transfer")}
        </Link>
      </div>
      <ul className="flex flex-col gap-2">{active.map(card)}</ul>

      {sharedWithMe.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg leading-8 font-semibold">{t("sharing.sharedWithMe")}</h2>
          <ul className="flex flex-col gap-2">
            {sharedWithMe.map((s) => (
              <li key={s.wallet.id}>
                <Link href={`/shared/${s.wallet.id}`} className="flex min-h-16 items-center gap-3 rounded-[16px] bg-surface px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.wallet.name}</p>
                    <p className="truncate text-sm leading-6 text-muted">
                      {t("sharing.sharedBy", { name: s.ownerName })} · {t(`sharing.${s.role}`)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg leading-7 font-semibold whitespace-nowrap">{formatMoney(s.wallet.balanceUsd, "USD")}</p>
                    <p className="whitespace-nowrap text-muted">{formatMoney(s.wallet.balanceKhr, "KHR")}</p>
                  </div>
                  <ChevronRight size={20} aria-hidden className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {archived.length > 0 ? (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("wallets.archivedList")}</summary>
          <ul className="flex flex-col gap-2 opacity-80">{archived.map(card)}</ul>
        </details>
      ) : null}

      <section>
        <h2 className="text-lg leading-8 font-semibold">{t("wallets.transfers")}</h2>
        <TransferList transfers={transfers} />
      </section>
    </div>
  );
}
