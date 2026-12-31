import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { getContext } from "@/server/context";
import { previewInvite } from "@/server/services/sharing";
import { AcceptButton } from "./accept-button";

export async function generateMetadata() {
  const t = await getTranslations("sharing");
  return { title: t("acceptTitle") };
}

export default async function InvitePage({ params }: PageProps<"/[locale]/invite/[token]">) {
  await getContext();
  const { token } = await params;
  const t = await getTranslations();
  const invite = await previewInvite(token);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("sharing.acceptTitle")} />
      {invite.status === "ok" ? (
        <section className="flex flex-col gap-3 rounded-[16px] bg-surface p-4">
          <p>{t("sharing.acceptIntro", { owner: invite.ownerName, wallet: invite.walletName })}</p>
          <p className="text-sm text-muted">
            {t("sharing.acceptRole", { role: t(`sharing.${invite.role}`) })} · {t(`sharing.${invite.role}Help`)}
          </p>
          <p className="text-sm text-muted">{t("sharing.notInReports")}</p>
          <AcceptButton token={token} />
        </section>
      ) : (
        <p role="alert" className="rounded-[16px] bg-surface p-4">
          {t("sharing.acceptInvalid")}
        </p>
      )}
    </div>
  );
}
