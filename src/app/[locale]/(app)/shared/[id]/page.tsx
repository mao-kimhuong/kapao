import { Pencil, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RecordRow } from "@/components/record-row";
import { Link } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getContext } from "@/server/context";
import { ServiceError } from "@/server/services/errors";
import { getSharedWallet, listMembers, listSharedRecords } from "@/server/services/sharing";
import { LeaveButton } from "./leave-button";

export async function generateMetadata() {
  const t = await getTranslations("sharing");
  return { title: t("sharedWithMe") };
}

/** A wallet someone shared with the user. Everything here goes through the sharing permission check. */
export default async function SharedWalletPage({ params }: PageProps<"/[locale]/shared/[id]">) {
  const { id } = await params;
  const { userId, locale } = await getContext();
  const t = await getTranslations();
  const view = await getSharedWallet(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [records, members] = await Promise.all([listSharedRecords(userId, id, { limit: 100 }), listMembers(userId, id)]);
  const canAdd = (view.role === "editor" || view.role === "owner") && !view.wallet.archived;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={view.wallet.name} closeHref="/wallets" closeLabel={t("common.close")} />
      <section className="flex flex-col gap-1 rounded-[16px] bg-surface p-4">
        <p className="text-sm text-muted">
          {t("sharing.sharedBy", { name: view.ownerName })} · {t(`sharing.${view.role}`)}
        </p>
        <p className="text-2xl font-bold">{formatMoney(view.wallet.balanceUsd, "USD")}</p>
        <p className="text-muted">{formatMoney(view.wallet.balanceKhr, "KHR")}</p>
        <p className="text-sm text-muted">{t("sharing.notInReports")}</p>
      </section>

      {canAdd ? (
        <Link href={`/shared/${id}/add`} className="btn btn-primary self-start">
          <Plus size={20} aria-hidden />
          {t("nav.add")}
        </Link>
      ) : null}

      <section>
        <h2 className="text-lg font-semibold">{t("history.title")}</h2>
        {records.items.length === 0 ? (
          <EmptyState title={t("history.emptyAll")} />
        ) : (
          <ul>
            {records.items.map((r) => {
              const mine = r.createdBy === userId || (r.createdBy === null && view.role === "owner");
              return (
                <li key={r.id}>
                  <RecordRow
                    record={{ ...r, walletName: `${formatShortDate(locale, r.date)} · ${t("sharing.addedBy", { name: mine ? t("sharing.you") : r.authorName })}` }}
                    locale={locale}
                    extra={
                      canAdd && mine ? (
                        <Link
                          href={`/shared/${id}/edit/${r.id}`}
                          aria-label={t("common.edit")}
                          className="flex h-12 w-10 items-center justify-center text-muted hover:text-primary"
                        >
                          <Pencil size={18} aria-hidden />
                        </Link>
                      ) : null
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{t("sharing.members")}</h2>
        <ul>
          {members.map((m) => (
            <li key={m.userId} className="flex min-h-12 items-center justify-between border-b border-border">
              <span>{m.userId === userId ? `${m.name} (${t("sharing.you")})` : m.name}</span>
              <span className="text-sm text-muted">{t(`sharing.${m.role}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      {view.role !== "owner" ? <LeaveButton walletId={id} /> : null}
    </div>
  );
}
