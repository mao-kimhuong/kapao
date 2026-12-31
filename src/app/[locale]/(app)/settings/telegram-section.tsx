"use client";

import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { connectTelegram, disconnectTelegram, setTelegramSummary } from "../actions";

type Props = { configured: boolean; connected: boolean; summaryOn: boolean };

export function TelegramSection({ configured, connected, summaryOn }: Props) {
  const t = useTranslations();
  const [link, setLink] = useState<string | null>(null);
  const [summary, setSummary] = useState(summaryOn);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!configured) return <p className="text-muted">{t("settings.telegramNotSetUp")}</p>;

  if (!connected) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted">{t("settings.telegramHelp")}</p>
        {link ? (
          <>
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-primary self-start">
              <Send size={20} aria-hidden />
              {t("settings.openTelegram")}
            </a>
            <p className="text-sm text-muted">{t("settings.linkHelp")}</p>
          </>
        ) : (
          <button
            type="button"
            disabled={pending}
            className="btn btn-primary self-start"
            onClick={() =>
              start(async () => {
                setError(null);
                const result = await connectTelegram();
                if (!result.ok) return setError(t(`errors.${result.error}`));
                setLink(result.data.url);
                window.open(result.data.url, "_blank", "noopener,noreferrer");
              })
            }
          >
            <Send size={20} aria-hidden />
            {t("settings.connect")}
          </button>
        )}
        <p className="text-sm text-muted">{t("settings.telegramPrivacy")}</p>
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold text-success">{t("settings.connected")}</p>
      <label className="flex min-h-12 items-center justify-between gap-3">
        <span>
          <span className="block font-semibold">{t("settings.dailySummary")}</span>
          <span className="block text-sm text-muted">{t("settings.dailySummaryHelp")}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={summary}
          disabled={pending}
          onChange={(e) => {
            const on = e.target.checked;
            setSummary(on);
            start(async () => {
              const result = await setTelegramSummary(on);
              if (!result.ok) {
                setSummary(!on);
                setError(t(`errors.${result.error}`));
              }
            });
          }}
          className="h-6 w-6 flex-none accent-[var(--primary)]"
        />
      </label>
      <p className="text-sm text-muted">{t("settings.telegramPrivacy")}</p>
      <button
        type="button"
        disabled={pending}
        className="btn btn-outline self-start"
        onClick={() =>
          start(async () => {
            const result = await disconnectTelegram();
            if (!result.ok) setError(t(`errors.${result.error}`));
          })
        }
      >
        {t("settings.disconnect")}
      </button>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
