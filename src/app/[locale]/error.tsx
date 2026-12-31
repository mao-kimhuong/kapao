"use client";

import { useTranslations } from "next-intl";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations();
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-start justify-center gap-4 px-4">
      <h1 className="text-2xl font-bold">{t("errors.errorTitle")}</h1>
      <p className="text-muted">{t("errors.generic")}</p>
      <button type="button" onClick={reset} className="btn btn-primary">
        {t("common.retry")}
      </button>
    </main>
  );
}
