import { ChevronRight, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/language-switch";
import { PageHeader } from "@/components/page-header";
import { Link } from "@/i18n/navigation";
import { DEFAULT_TIME_ZONE, todayIn } from "@/lib/dates";
import { getContext } from "@/server/context";
import { getLinkForUser } from "@/server/services/telegram";
import { telegramConfigured } from "@/server/telegram/api";
import { AccountSection } from "./account-section";
import { SettingsForm } from "./settings-form";
import { TelegramSection } from "./telegram-section";

// Money tools, reachable on phones from Settings (the bottom bar has room for five)
const TOOLS = [
  { href: "/wallets", key: "wallets" },
  { href: "/budgets", key: "budgets" },
  { href: "/recurring", key: "recurring" },
  { href: "/goals", key: "goals" },
  { href: "/debts", key: "debts" },
  { href: "/assistant", key: "ai" },
] as const;

export async function generateMetadata() {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default async function SettingsPage() {
  const { user, userId, settings, locale } = await getContext();
  const thisMonth = todayIn(settings.timezone).slice(0, 7);
  const telegram = await getLinkForUser(userId);
  const t = await getTranslations();
  const zones = Intl.supportedValuesOf("timeZone");
  const timezones = [DEFAULT_TIME_ZONE, ...zones.filter((z) => z !== DEFAULT_TIME_ZONE)];
  if (!timezones.includes(settings.timezone)) timezones.unshift(settings.timezone);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("settings.title")} />

      <section className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("settings.language")}</h2>
        <LanguageSwitch persist />
      </section>

      <SettingsForm settings={settings} timezones={timezones} />

      <section className="flex flex-col gap-3 rounded-[16px] bg-surface p-4">
        <h2 className="text-lg font-semibold">{t("settings.telegram")}</h2>
        <TelegramSection
          key={telegram ? "on" : "off"}
          configured={telegramConfigured()}
          connected={telegram !== null}
          summaryOn={telegram?.summaryOn ?? false}
        />
      </section>

      <section className="flex flex-col gap-2">
        <Link href="/settings/categories" className="flex min-h-14 items-center justify-between rounded-[16px] bg-surface px-4">
          <span className="font-semibold">{t("settings.categories")}</span>
          <ChevronRight size={20} aria-hidden className="text-muted" />
        </Link>
        {TOOLS.map((tool) => (
          <Link key={tool.key} href={tool.href} className="flex min-h-14 items-center justify-between rounded-[16px] bg-surface px-4">
            <span className="font-semibold">{t(`nav.${tool.key}`)}</span>
            <ChevronRight size={20} aria-hidden className="text-muted" />
          </Link>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("export.title")}</h2>
        <a href="/api/export" download className="flex min-h-14 items-center justify-between gap-3 rounded-[16px] bg-surface px-4 py-2">
          <span>
            <span className="block font-semibold">{t("export.csv")}</span>
            <span className="block text-sm text-muted">{t("settings.exportHelp")}</span>
          </span>
          <Download size={20} aria-hidden className="flex-none text-muted" />
        </a>
        <a href={`/api/export/xlsx?lang=${locale}`} download className="flex min-h-14 items-center justify-between gap-3 rounded-[16px] bg-surface px-4 py-2">
          <span>
            <span className="block font-semibold">{t("export.excel")}</span>
            <span className="block text-sm text-muted">{t("export.excelHelp")}</span>
          </span>
          <Download size={20} aria-hidden className="flex-none text-muted" />
        </a>
        <form action="/api/export/pdf" method="get" className="flex flex-col gap-2 rounded-[16px] bg-surface px-4 py-3">
          <span className="font-semibold">{t("export.pdf")}</span>
          <span className="text-sm text-muted">{t("export.pdfHelp")}</span>
          <input type="hidden" name="lang" value={locale} />
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">{t("export.month")}</span>
              <input type="month" name="m" required defaultValue={thisMonth} max={thisMonth} className="field" />
            </label>
            <button type="submit" className="btn btn-outline">
              <Download size={20} aria-hidden />
              {t("export.download")}
            </button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("settings.account")}</h2>
        <AccountSection email={user.email} />
        <p className="flex gap-4 text-sm">
          <Link href="/privacy" className="font-semibold text-primary">
            {t("legal.privacyTitle")}
          </Link>
          <Link href="/terms" className="font-semibold text-primary">
            {t("legal.termsTitle")}
          </Link>
        </p>
      </section>
    </div>
  );
}
