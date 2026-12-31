import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/record-form";
import { todayIn } from "@/lib/dates";
import { readDraft } from "@/lib/draft-url";
import { getAiStatus } from "@/server/services/ai-usage";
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
  const [categories, wallets, ai] = await Promise.all([listCategories(userId), listWallets(userId), getAiStatus(userId)]);
  const today = todayIn(settings.timezone);
  const t = await getTranslations("ai");
  // A draft from the AI helper: shown for the user to check; nothing is saved yet
  const draft = readDraft(params);
  const walletParam = typeof params.wallet === "string" ? params.wallet : undefined;
  const walletId = wallets.find((w) => w.id === walletParam)?.id ?? wallets[0].id;
  return (
    <RecordForm
      initial={{
        type: draft.type,
        amount: draft.amount ?? "0",
        currency: draft.amount ? draft.currency : "KHR",
        categoryId: categories.some((c) => c.id === draft.categoryId) ? (draft.categoryId ?? null) : null,
        walletId,
        note: draft.note ?? "",
        date: draft.date ?? today,
      }}
      notice={draft.fromAi ? t("draftReady") : undefined}
      aiLink={ai.enabled ? t("useAi") : undefined}
      categories={categories}
      wallets={wallets}
      rate={settings.khrPerUsd}
      today={today}
    />
  );
}
