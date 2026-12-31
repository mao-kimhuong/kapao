import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DebtStatus } from "@/components/debt-summary";
import { PageHeader } from "@/components/page-header";
import { formatShortDate, todayIn } from "@/lib/dates";
import { toScaled } from "@/lib/money";
import { getContext } from "@/server/context";
import { getDebt, listDebtPayments } from "@/server/services/debts";
import { ServiceError } from "@/server/services/errors";
import { listWallets } from "@/server/services/wallets";
import { DebtForm } from "../debt-form";
import { PaymentForm, PaymentList } from "./payments";

export async function generateMetadata() {
  const t = await getTranslations("debts");
  return { title: t("title") };
}

export default async function DebtPage({ params }: PageProps<"/[locale]/debts/[id]">) {
  const { id } = await params;
  const { userId, settings, locale } = await getContext();
  const t = await getTranslations();
  const debt = await getDebt(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [payments, wallets, allWallets] = await Promise.all([
    listDebtPayments(userId, id),
    listWallets(userId),
    listWallets(userId, { includeArchived: true }),
  ]);
  const today = todayIn(settings.timezone);
  const open = toScaled(debt.remaining, 2) > 0n;
  const formWallets = allWallets.filter((w) => !w.archived || w.id === debt.walletId);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={debt.person} closeHref="/debts" closeLabel={t("common.close")} />
      <section className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
        <p className="text-sm text-muted">
          {t(debt.direction === "owed_to_me" ? "debts.owedToMe" : "debts.iOwe")} · {formatShortDate(locale, debt.date)} ·{" "}
          {debt.walletName}
        </p>
        <DebtStatus debt={debt} locale={locale} today={today} />
        {debt.note ? <p>{debt.note}</p> : null}
      </section>

      {open ? (
        <section className="rounded-[16px] bg-surface p-4">
          <PaymentForm
            debtId={debt.id}
            currency={debt.currency}
            wallets={wallets}
            defaultWalletId={wallets.some((w) => w.id === debt.walletId) ? debt.walletId : wallets[0].id}
            today={today}
            label={t(debt.direction === "owed_to_me" ? "debts.paymentReceived" : "debts.paymentMade")}
          />
        </section>
      ) : null}

      <section>
        <h2 className="text-lg font-semibold">{t("debts.payments")}</h2>
        <PaymentList payments={payments} currency={debt.currency} />
      </section>

      <details className="rounded-[16px] border border-border p-4">
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("debts.edit")}</summary>
        <DebtForm debt={debt} wallets={formWallets} today={today} mainCurrency={settings.mainCurrency} />
      </details>
    </div>
  );
}
