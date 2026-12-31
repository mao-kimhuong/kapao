import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/components/auth-forms";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default async function Page({ searchParams }: PageProps<"/[locale]/reset-password">) {
  const t = await getTranslations("auth");
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && token.length > 0 && !error;
  return (
    <>
      <h1 className="text-2xl leading-9 font-bold">{t("resetTitle")}</h1>
      <ResetPasswordForm token={valid ? token : null} />
    </>
  );
}
