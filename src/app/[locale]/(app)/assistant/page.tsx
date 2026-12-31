import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { getContext } from "@/server/context";
import { getAiStatus } from "@/server/services/ai-usage";
import { Assistant } from "./assistant";

export async function generateMetadata() {
  const t = await getTranslations("ai");
  return { title: t("title") };
}

export default async function AssistantPage() {
  const { userId } = await getContext();
  const t = await getTranslations();
  const status = await getAiStatus(userId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("ai.title")} />
      <p className="text-muted">{t("ai.intro")}</p>
      {status.enabled ? <Assistant status={status} /> : <p className="rounded-[16px] bg-surface p-4">{t("ai.off")}</p>}
    </div>
  );
}
