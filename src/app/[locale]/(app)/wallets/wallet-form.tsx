"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { archiveWallet, removeWalletAction, saveWallet } from "../actions";

type Props = {
  wallet?: { id: string; name: string; kind: "cash" | "bank" | "ewallet"; openingUsd: string; openingKhr: string; archived: boolean };
};

export function WalletForm({ wallet }: Props) {
  const t = useTranslations();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const result = await saveWallet(
        {
          name: form.get("name"),
          kind: form.get("kind"),
          openingUsd: form.get("openingUsd"),
          openingKhr: form.get("openingKhr"),
        },
        wallet?.id,
      );
      if (!result.ok) return setError(t(`errors.${result.error}`));
      router.push("/wallets");
    });
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, done: (data: unknown) => void) {
    setError(null);
    start(async () => {
      const result = await fn();
      if (!result.ok) return setError(t(`errors.${result.error as "generic"}`));
      done(result.data);
    });
  }

  const opening = (v: string | undefined, khr: boolean) =>
    v === undefined || Number(v) === 0 ? "" : khr ? v.replace(/\.00$/, "") : v;

  return (
    <form action={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("wallets.name")}</span>
        <input name="name" required maxLength={40} defaultValue={wallet?.name} className="field" />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">{t("wallets.kind")}</legend>
        <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface p-1">
          {(["cash", "bank", "ewallet"] as const).map((k) => (
            <label key={k} className="relative">
              <input
                type="radio"
                name="kind"
                value={k}
                defaultChecked={(wallet?.kind ?? "cash") === k}
                className="peer absolute inset-0 opacity-0"
              />
              <span className="flex h-12 items-center justify-center rounded-[10px] px-1 text-center text-sm font-semibold peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary">
                {t(`wallets.${k}`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("wallets.openingUsd")}</span>
          <input name="openingUsd" inputMode="decimal" placeholder="$0.00" defaultValue={opening(wallet?.openingUsd, false)} className="field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("wallets.openingKhr")}</span>
          <input name="openingKhr" inputMode="numeric" placeholder="៛0" defaultValue={opening(wallet?.openingKhr, true)} className="field" />
        </label>
      </div>
      <p className="-mt-2 text-sm text-muted">{t("wallets.openingHint")}</p>

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {message ? <p role="status">{message}</p> : null}

      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? t("common.saving") : t("common.save")}
      </button>

      {wallet ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {wallet.archived ? (
            <button
              type="button"
              disabled={pending}
              className="btn btn-outline"
              onClick={() => act(() => archiveWallet(wallet.id, false), () => router.push("/wallets"))}
            >
              {t("common.restore")}
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              className="btn btn-outline"
              onClick={() => act(() => archiveWallet(wallet.id, true), () => router.push("/wallets"))}
            >
              {t("common.archive")}
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            className="btn btn-outline text-danger"
            onClick={() =>
              act(
                () => removeWalletAction(wallet.id),
                (data) => {
                  if (data === "archived") setMessage(t("wallets.removedArchived"));
                  else router.push("/wallets");
                },
              )
            }
          >
            {t("common.remove")}
          </button>
        </div>
      ) : null}
    </form>
  );
}
