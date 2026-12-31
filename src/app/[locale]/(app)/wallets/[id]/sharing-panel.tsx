"use client";

import { Copy, Link2, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/dates";
import type { Invite, Member } from "@/server/services/sharing";
import { cancelInviteAction, createInviteAction, removeMemberAction, setMemberRoleAction } from "../../actions";

/** The owner's view: people with access, open invitations, and a new invitation link. */
export function SharingPanel({ walletId, members, invites }: { walletId: string; members: Member[]; invites: Invite[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) return setError(t(`errors.${(result.error ?? "generic") as "generic"}`));
      router.refresh();
    });

  return (
    <section className="flex flex-col gap-4 rounded-[16px] border border-border p-4">
      <div>
        <h2 className="text-lg font-semibold">{t("sharing.title")}</h2>
        <p className="text-sm text-muted">{t("sharing.intro")}</p>
      </div>

      <div>
        <h3 className="font-semibold">{t("sharing.members")}</h3>
        <ul>
          {members.map((m) => (
            <li key={m.userId} className="flex min-h-14 flex-wrap items-center gap-2 border-b border-border py-1">
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              {m.role === "owner" ? (
                <span className="text-sm text-muted">{t("sharing.owner")}</span>
              ) : (
                <>
                  <select
                    value={m.role}
                    aria-label={t("sharing.role")}
                    disabled={pending}
                    onChange={(e) => act(() => setMemberRoleAction(walletId, m.userId, e.target.value))}
                    className="field w-auto"
                  >
                    <option value="editor">{t("sharing.editor")}</option>
                    <option value="viewer">{t("sharing.viewer")}</option>
                  </select>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`${t("sharing.remove")}: ${m.name}`}
                    className="flex h-12 w-10 items-center justify-center text-muted hover:text-danger"
                    onClick={() => act(() => removeMemberAction(walletId, m.userId))}
                  >
                    <Trash2 size={18} aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">{t("sharing.invite")}</h3>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{t("sharing.role")}</legend>
          {(["editor", "viewer"] as const).map((r) => (
            <label key={r} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[10px] bg-surface p-3">
              <input
                type="radio"
                name="invite-role"
                checked={role === r}
                onChange={() => setRole(r)}
                className="mt-1 h-5 w-5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">{t(`sharing.${r}`)}</span>
                <span className="block text-sm text-muted">{t(`sharing.${r}Help`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          disabled={pending}
          className="btn btn-primary self-start"
          onClick={() =>
            start(async () => {
              setError(null);
              setCopied(false);
              const result = await createInviteAction(walletId, role);
              if (!result.ok) return setError(t(`errors.${result.error}`));
              setLink(`${window.location.origin}/${locale}/invite/${result.data.token}`);
              router.refresh();
            })
          }
        >
          <Link2 size={20} aria-hidden />
          {t("sharing.createLink")}
        </button>
        {link ? (
          <div className="flex flex-col gap-2 rounded-[10px] bg-primary-soft p-3">
            <p className="text-sm">{t("sharing.linkReady")}</p>
            <input readOnly value={link} aria-label={t("sharing.createLink")} className="field" onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="btn btn-outline self-start"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              <Copy size={18} aria-hidden />
              {copied ? t("sharing.copied") : t("sharing.copy")}
            </button>
          </div>
        ) : null}
      </div>

      {invites.length > 0 ? (
        <div>
          <h3 className="font-semibold">{t("sharing.activeInvites")}</h3>
          <ul>
            {invites.map((i) => (
              <li key={i.id} className="flex min-h-14 items-center gap-2 border-b border-border">
                <span className="min-w-0 flex-1">
                  <span className="block">{t(`sharing.${i.role}`)}</span>
                  <span className="block text-sm text-muted">
                    {t("sharing.expires", { date: formatShortDate(locale, i.expiresAt.slice(0, 10)) })}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-outline text-danger"
                  onClick={() => act(() => cancelInviteAction(walletId, i.id))}
                >
                  {t("sharing.cancel")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}
