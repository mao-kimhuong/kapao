import { getTranslations } from "next-intl/server";
import { SignInForm } from "@/components/auth-forms";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signInTitle") };
}

export default async function Page({ searchParams }: PageProps<"/[locale]/sign-in">) {
  const t = await getTranslations("auth");
  const { deleted } = await searchParams;
  return (
    <>
      <h1 className="text-2xl leading-9 font-bold">{t("signInTitle")}</h1>
      <p className="text-muted">{t("tagline")}</p>
      {deleted === "all" || deleted === "data" ? (
        <p role="status" className="rounded-[10px] bg-surface p-3">
          {t(deleted === "all" ? "accountDeleted" : "dataDeleted")}
        </p>
      ) : null}
      <SignInForm />
    </>
  );
}
