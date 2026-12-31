import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { listWallets } from "@/server/services/wallets";
import { RecurringForm } from "../recurring-form";

export async function generateMetadata() {
  const t = await getTranslations("recurring");
  return { title: t("add") };
}

export default async function NewRecurringPage() {
  const { userId, settings } = await getContext();
  const t = await getTranslations();
  const [categories, wallets] = await Promise.all([listCategories(userId), listWallets(userId)]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("recurring.add")} closeHref="/recurring" closeLabel={t("common.close")} />
      <RecurringForm
        categories={categories}
        wallets={wallets}
        today={todayIn(settings.timezone)}
        mainCurrency={settings.mainCurrency}
      />
    </div>
  );
}
