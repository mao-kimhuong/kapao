import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { Link } from "@/i18n/navigation";

/** Public pages (privacy, terms): readable without an account. */
export default async function LegalLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-4 lg:py-8">
      <div className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <Logo />
          <span className="text-2xl leading-9 font-bold">{t("common.brand")}</span>
        </Link>
        <LanguageSwitch />
      </div>
      {children}
    </main>
  );
}
