import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { ServiceError } from "@/server/services/errors";
import { getRecurring } from "@/server/services/recurring";
import { listWallets } from "@/server/services/wallets";
import { RecurringForm } from "../recurring-form";

export async function generateMetadata() {
  const t = await getTranslations("recurring");
  return { title: t("edit") };
}

export default async function EditRecurringPage({ params }: PageProps<"/[locale]/recurring/[id]">) {
  const { id } = await params;
  const { userId, settings } = await getContext();
  const t = await getTranslations();
  const rule = await getRecurring(userId, id).catch((e) => {
    if (e instanceof ServiceError) notFound();
    throw e;
  });
  const [categories, wallets] = await Promise.all([listCategories(userId), listWallets(userId)]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("recurring.edit")} closeHref="/recurring" closeLabel={t("common.close")} />
      <RecurringForm
        rule={rule}
        categories={categories}
        wallets={wallets}
        today={todayIn(settings.timezone)}
        mainCurrency={settings.mainCurrency}
      />
    </div>
  );
}
