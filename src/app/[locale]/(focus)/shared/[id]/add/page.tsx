import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { ServiceError } from "@/server/services/errors";
import { getSettings } from "@/server/services/settings";
import { getSharedWallet, requireWalletAccess, sharedCategories } from "@/server/services/sharing";

/** Add a record to a shared wallet. It goes into the owner's books with the owner's rate. */
export default async function SharedAddPage({ params }: PageProps<"/[locale]/shared/[id]/add">) {
  const { id } = await params;
  const { userId, settings } = await getContext();
  const access = await requireWalletAccess(userId, id, "add").catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [view, categories, ownerSettings] = await Promise.all([
    getSharedWallet(userId, id),
    sharedCategories(userId, id),
    getSettings(access.ownerId),
  ]);
  const today = todayIn(settings.timezone);
  return (
    <RecordForm
      sharedWalletId={id}
      initial={{ type: "expense", amount: "0", currency: "KHR", categoryId: null, walletId: id, note: "", date: today }}
      categories={categories}
      wallets={[{ id, name: view.wallet.name }]}
      rate={ownerSettings.khrPerUsd}
      today={today}
    />
  );
}
