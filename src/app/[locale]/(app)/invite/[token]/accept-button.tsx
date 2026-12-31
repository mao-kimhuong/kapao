"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { acceptInviteAction } from "../../actions";

export function AcceptButton({ token }: { token: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className="btn btn-primary self-start"
        onClick={() =>
          start(async () => {
            const result = await acceptInviteAction(token);
            if (!result.ok) return setError(t(`errors.${result.error}`));
            router.replace(`/shared/${result.data}`);
          })
        }
      >
        {t("sharing.accept")}
      </button>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}
