import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/record-form";
import { todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { listWallets } from "@/server/services/wallets";

export async function generateMetadata() {
  const t = await getTranslations("add");
  return { title: t("title") };
}

export default async function AddPage({ searchParams }: PageProps<"/[locale]/add">) {
  const { userId, settings } = await getContext();
  const params = await searchParams;
  const [categories, wallets] = await Promise.all([listCategories(userId), listWallets(userId)]);
  const today = todayIn(settings.timezone);
  const walletParam = typeof params.wallet === "string" ? params.wallet : undefined;
  const walletId = wallets.find((w) => w.id === walletParam)?.id ?? wallets[0].id;
  return (
    <RecordForm
      initial={{
        type: params.type === "income" ? "income" : "expense",
        amount: "0",
        currency: "KHR",
        categoryId: null,
        walletId,
        note: "",
        date: today,
      }}
      categories={categories}
      wallets={wallets}
      rate={settings.khrPerUsd}
      today={today}
    />
  );
}
