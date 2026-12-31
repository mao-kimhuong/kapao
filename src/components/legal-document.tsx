import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { fillLegal, LEGAL } from "@/lib/legal";

type Section = { title: string; body: string };

/** A privacy policy or terms page from the message files, with the operator details filled in. */
export async function LegalDocument({ kind }: { kind: "privacy" | "terms" }) {
  const t = await getTranslations("legal");
  const locale = await getLocale();
  const sections = t.raw(kind) as Section[];
  return (
    <article className="flex flex-col gap-5">
      {LEGAL.draft ? (
        <p role="note" className="rounded-[10px] border border-warning p-3 font-semibold text-warning">
          {t("draftBanner")}
        </p>
      ) : null}
      <header>
        <h1 className="text-2xl leading-9 font-bold">{t(kind === "privacy" ? "privacyTitle" : "termsTitle")}</h1>
        <p className="text-sm text-muted">{t("updated", { updated: LEGAL.updated })}</p>
      </header>
      {sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          <p>{fillLegal(s.body, locale)}</p>
        </section>
      ))}
      <p className="text-sm">
        <Link href={kind === "privacy" ? "/terms" : "/privacy"} className="font-semibold text-primary">
          {t(kind === "privacy" ? "termsTitle" : "privacyTitle")}
        </Link>
      </p>
    </article>
  );
}
