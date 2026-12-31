import { useTranslations } from "next-intl";

/** Grey blocks while a page loads. */
export function PageSkeleton({ card = false }: { card?: boolean }) {
  const t = useTranslations("common");
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-busy="true">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <div className="h-9 w-40 rounded-[10px] bg-surface" />
      {card ? <div className="h-56 rounded-[16px] bg-surface" /> : <div className="h-12 rounded-[14px] bg-surface" />}
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[10px] bg-surface" />
          <div className="h-10 flex-1 rounded-[10px] bg-surface" />
        </div>
      ))}
    </div>
  );
}
