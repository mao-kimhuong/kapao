import { getTranslations } from "next-intl/server";
import { LegalDocument } from "@/components/legal-document";

export async function generateMetadata() {
  const t = await getTranslations("legal");
  return { title: t("privacyTitle") };
}

export default function Page() {
  return <LegalDocument kind="privacy" />;
}
