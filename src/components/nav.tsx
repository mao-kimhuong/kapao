"use client";

import { ChartColumn, Goal, HandCoins, House, List, PiggyBank, Plus, Repeat, SlidersHorizontal, Sparkles, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Logo } from "./logo";

const ITEMS = [
  { href: "/", key: "home", Icon: House },
  { href: "/history", key: "history", Icon: List },
  { href: "/reports", key: "reports", Icon: ChartColumn },
  { href: "/wallets", key: "wallets", Icon: Wallet },
  { href: "/budgets", key: "budgets", Icon: PiggyBank },
  { href: "/recurring", key: "recurring", Icon: Repeat },
  { href: "/goals", key: "goals", Icon: Goal },
  { href: "/debts", key: "debts", Icon: HandCoins },
  { href: "/assistant", key: "ai", Icon: Sparkles },
  { href: "/settings", key: "settings", Icon: SlidersHorizontal },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Bottom bar on phones: Home, History, +, Reports, Settings. */
export function BottomNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const items = ITEMS.filter((i) => ["home", "history", "reports", "settings"].includes(i.key));
  const left = items.slice(0, 2);
  const right = items.slice(2);
  const item = ({ href, key, Icon }: (typeof ITEMS)[number]) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={key}
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex h-14 flex-col items-center justify-center gap-1 text-xs leading-5 ${
          active ? "font-semibold text-primary" : "font-medium text-muted"
        }`}
      >
        <Icon size={24} strokeWidth={2} aria-hidden />
        <span className="max-w-full truncate px-1">{t(key)}</span>
      </Link>
    );
  };
  return (
    <nav
      aria-label={t("main")}
      className="fixed inset-x-0 bottom-0 z-20 grid h-20 grid-cols-5 items-center border-t border-border bg-bg px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {left.map(item)}
      <Link
        href="/add"
        aria-label={t("add")}
        className="flex h-15 w-15 items-center justify-center justify-self-center rounded-full bg-primary text-on-primary"
      >
        <Plus size={30} strokeWidth={2.5} aria-hidden />
      </Link>
      {right.map(item)}
    </nav>
  );
}

/** Side menu on desktop. */
export function SideNav() {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <nav aria-label={t("nav.main")} className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-1 border-r border-border px-4 py-6 lg:flex">
      <Link href="/" className="mb-6 flex items-center gap-2 px-2">
        <Logo />
        <span className="text-2xl font-bold">{t("common.brand")}</span>
      </Link>
      <Link href="/add" className="btn btn-primary mb-4 w-full">
        <Plus size={20} aria-hidden />
        {t("nav.add")}
      </Link>
      {ITEMS.map(({ href, key, Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 rounded-[10px] px-3 ${
              active ? "bg-primary-soft font-semibold text-primary" : "text-text hover:bg-surface"
            }`}
          >
            <Icon size={22} aria-hidden />
            {t(`nav.${key}`)}
          </Link>
        );
      })}
    </nav>
  );
}
