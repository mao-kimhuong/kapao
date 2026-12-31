import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/record-form";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { ServiceError } from "@/server/services/errors";
import { getTransaction } from "@/server/services/transactions";
import { listWallets } from "@/server/services/wallets";

export async function generateMetadata() {
  const t = await getTranslations("add");
  return { title: t("editTitle") };
}

export default async function EditPage({ params }: PageProps<"/[locale]/edit/[id]">) {
  const { id } = await params;
  const { userId, settings } = await getContext();
  const record = await getTransaction(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [categories, wallets] = await Promise.all([
    listCategories(userId, { includeArchived: true }),
    listWallets(userId, { includeArchived: true }),
  ]);
  // Archived items stay available only if this record already uses them
  const usable = <T extends { id: string; archived: boolean }>(items: T[], keep: string) =>
    items.filter((i) => !i.archived || i.id === keep);
  const amount = record.currency === "KHR" ? record.amount.replace(/\.00$/, "") : record.amount.replace(/\.?0+$/, "");
  return (
    <RecordForm
      id={record.id}
      initial={{
        type: record.type,
        amount,
        currency: record.currency,
        categoryId: record.categoryId,
        walletId: record.walletId,
        note: record.note ?? "",
        date: record.date,
      }}
      categories={usable(categories, record.categoryId)}
      wallets={usable(wallets, record.walletId)}
      rate={record.khrPerUsd}
      today={todayIn(settings.timezone)}
    />
  );
}
