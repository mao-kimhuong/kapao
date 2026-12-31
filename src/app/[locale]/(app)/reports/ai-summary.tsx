"use client";

import { Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Link } from "@/i18n/navigation";
import { aiMonthSummary } from "../actions";

/** "Write a summary" for a month. Numbers come from SQL; the AI only writes the sentences. */
export function AiSummary({ month, consented }: { month: string; consented: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="flex flex-col gap-2 rounded-[16px] border border-border p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Sparkles size={18} aria-hidden className="text-primary" />
        {t("ai.summaryTitle")}
      </h3>
      {text ? (
        <p aria-live="polite">{text}</p>
      ) : consented ? (
        <button
          type="button"
          disabled={pending}
          className="btn btn-outline self-start"
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await aiMonthSummary(month, locale);
              if (!result.ok) return setError(t(`errors.${result.error}`));
              setText(result.data?.text ?? t("telegram.summaryNone"));
            })
          }
        >
          {pending ? t("ai.reading") : t("ai.summaryButton")}
        </button>
      ) : (
        <Link href="/assistant" className="btn btn-outline self-start">
          {t("ai.noticeTitle")}
        </Link>
      )}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <p className="text-sm text-muted">{t("ai.summaryNote")}</p>
    </section>
  );
}
