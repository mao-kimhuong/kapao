import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth-forms";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("forgotTitle") };
}

export default async function Page() {
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl leading-9 font-bold">{t("forgotTitle")}</h1>
      <ForgotPasswordForm />
    </>
  );
}
