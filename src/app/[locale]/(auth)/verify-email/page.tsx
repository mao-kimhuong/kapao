import { getTranslations } from "next-intl/server";
import { VerifyEmailForm } from "@/components/auth-forms";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("verifyTitle") };
}

export default async function Page({ searchParams }: PageProps<"/[locale]/verify-email">) {
  const t = await getTranslations("auth");
  const { email } = await searchParams;
  const address = typeof email === "string" && email.includes("@") ? email.slice(0, 200) : null;
  return (
    <>
      <h1 className="text-2xl leading-9 font-bold">{t("verifyTitle")}</h1>
      {address ? (
        <VerifyEmailForm email={address} />
      ) : (
        <Link href="/sign-in" className="btn btn-primary">
          {t("signIn")}
        </Link>
      )}
    </>
  );
}
