import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";
import { authConfigured } from "@/server/auth";

export default async function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Logo />
          <span className="text-2xl leading-9 font-bold">{t("common.brand")}</span>
        </div>
        <LanguageSwitch />
      </div>
      {authConfigured() ? null : (
        <p role="alert" className="rounded-[10px] border border-warning p-3 text-warning">
          {t("auth.notConfigured")}
        </p>
      )}
      <div className="flex flex-col gap-4 lg:mt-12">{children}</div>
    </main>
  );
}
