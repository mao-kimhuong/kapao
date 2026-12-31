"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { saveSettings } from "@/app/[locale]/(app)/actions";

/** Switches language. Signed in, it also saves the choice in Settings. */
export function LanguageSwitch({ persist = false }: { persist?: boolean }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const next = locale === "km" ? "en" : "km";
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={t("switchLanguage")}
      lang={next}
      onClick={() =>
        start(async () => {
          if (persist) await saveSettings({ locale: next });
          const query = typeof window === "undefined" ? "" : window.location.search;
          router.replace(`${pathname}${query}`, { locale: next });
        })
      }
      className="h-12 shrink-0 rounded-full border border-border-strong bg-surface-raised px-4 font-semibold text-primary"
    >
      {t("otherLanguage")}
    </button>
  );
}
