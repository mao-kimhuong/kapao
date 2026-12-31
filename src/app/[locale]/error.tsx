"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations();
  // Tell the server (scrubbed there; no personal data is kept)
  useEffect(() => {
    fetch("/api/client-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: error.name, message: error.message, digest: error.digest, path: location.pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [error]);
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
