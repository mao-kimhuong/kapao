import { getTranslations } from "next-intl/server";
import { SignInForm } from "@/components/auth-forms";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signInTitle") };
}

export default async function Page() {
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl leading-9 font-bold">{t("signInTitle")}</h1>
      <p className="text-muted">{t("tagline")}</p>
      <SignInForm />
    </>
  );
}
