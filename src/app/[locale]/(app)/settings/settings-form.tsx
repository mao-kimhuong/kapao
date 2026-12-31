"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { Settings } from "@/server/services/settings";
import { saveSettings } from "../actions";

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 font-semibold">{label}</legend>
      <div className="grid gap-1 rounded-[14px] bg-surface p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-12 rounded-[10px] px-1 text-sm font-semibold ${value === o.value ? "bg-primary text-on-primary" : "text-text"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsForm({ settings, timezones }: { settings: Settings; timezones: string[] }) {
  const t = useTranslations();
  const [values, setValues] = useState(settings);
  const [rate, setRate] = useState(settings.khrPerUsd.replace(/\.00$/, ""));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function save(change: Record<string, string>) {
    setStatus(null);
    start(async () => {
      const result = await saveSettings(change);
      if (!result.ok) {
        setStatus({ ok: false, text: t(result.error === "invalid" && "khrPerUsd" in change ? "errors.rate" : `errors.${result.error}`) });
        return;
      }
      setValues(result.data);
      setStatus({ ok: true, text: t("settings.saved") });
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <Segmented
        label={t("settings.mainCurrency")}
        value={values.mainCurrency}
        options={[
          { value: "USD", label: `$ ${t("common.usd")}` },
          { value: "KHR", label: `៛ ${t("common.khr")}` },
        ]}
        onChange={(v) => save({ mainCurrency: v })}
      />

      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          save({ khrPerUsd: rate });
        }}
      >
        <label htmlFor="rate" className="font-semibold">
          {t("settings.rate")}
        </label>
        <div className="flex gap-2">
          <span className="flex h-12 items-center text-muted">$1 =</span>
          <input
            id="rate"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            inputMode="decimal"
            maxLength={12}
            className="field flex-1"
            aria-describedby="rate-help"
          />
          <button type="submit" disabled={pending} className="btn btn-outline">
            {t("common.save")}
          </button>
        </div>
        <p id="rate-help" className="text-sm text-muted">
          {t("settings.rateHelp")}
        </p>
      </form>

      <Segmented
        label={t("settings.theme")}
        value={values.theme}
        options={[
          { value: "system", label: t("settings.themeSystem") },
          { value: "light", label: t("settings.themeLight") },
          { value: "dark", label: t("settings.themeDark") },
        ]}
        onChange={(v) => save({ theme: v })}
      />

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("settings.timezone")}</span>
        <select value={values.timezone} onChange={(e) => save({ timezone: e.target.value })} className="field">
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <span className="text-sm text-muted">{t("settings.timezoneHelp")}</span>
      </label>

      <p role="status" aria-live="polite" className={`min-h-6 ${status?.ok === false ? "text-danger" : "text-success"}`}>
        {status?.text}
      </p>
    </div>
  );
}
