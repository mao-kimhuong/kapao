import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { todayIn } from "@/lib/dates";
import { toInputAmount } from "@/lib/money";
import { getContext } from "@/server/context";
import { ServiceError } from "@/server/services/errors";
import { getSharedRecord, getSharedWallet, requireWalletAccess, sharedCategories } from "@/server/services/sharing";

/** Edit one's own record in a shared wallet (the owner may edit any). */
export default async function SharedEditPage({ params }: PageProps<"/[locale]/shared/[id]/edit/[recordId]">) {
  const { id, recordId } = await params;
  const { userId, settings } = await getContext();
  const access = await requireWalletAccess(userId, id, "add").catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [view, categories, record] = await Promise.all([
    getSharedWallet(userId, id),
    sharedCategories(userId, id),
    getSharedRecord(userId, id, recordId).catch(() => null),
  ]);
  // "Can add" edits only their own records; the owner may edit any
  if (!record || (access.role !== "owner" && record.createdBy !== userId)) notFound();
  return (
    <RecordForm
      id={record.id}
      sharedWalletId={id}
      initial={{
        type: record.type,
        amount: toInputAmount(record.amount, record.currency),
        currency: record.currency,
        categoryId: record.categoryId,
        walletId: id,
        note: record.note ?? "",
        date: record.date,
      }}
      categories={categories}
      wallets={[{ id, name: view.wallet.name }]}
      rate={record.khrPerUsd}
      today={todayIn(settings.timezone)}
    />
  );
}
