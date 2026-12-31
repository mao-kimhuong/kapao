"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { deleteAccount } from "../actions";

export function AccountSection({ email }: { email: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">{t("settings.signedInAs", { email })}</p>
      <button
        type="button"
        className="btn btn-outline self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              await authClient.signOut();
            } finally {
              router.replace("/sign-in");
              router.refresh();
            }
          })
        }
      >
        <LogOut size={20} aria-hidden />
        {t("auth.signOut")}
      </button>

      <div className="flex flex-col gap-2 rounded-[16px] border border-danger p-4">
        <h3 className="font-semibold text-danger">{t("settings.deleteAccount")}</h3>
        <p className="text-sm">{t("settings.deleteHelp")}</p>
        <label className="flex flex-col gap-1">
          <span className="text-sm">{t("settings.deleteConfirm")}</span>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="field" />
        </label>
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-danger"
          disabled={pending || confirm !== t("settings.deleteWord")}
          onClick={() =>
            start(async () => {
              const result = await deleteAccount(confirm);
              if (!result.ok) return setError(t(`errors.${result.error}`));
              router.replace(`/sign-in?deleted=${result.data.login === "deleted" ? "all" : "data"}`);
              router.refresh();
            })
          }
        >
          {t("settings.deleteButton")}
        </button>
      </div>
    </div>
  );
}
