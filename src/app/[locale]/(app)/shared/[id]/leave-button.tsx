"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { leaveWalletAction } from "../../actions";

export function LeaveButton({ walletId }: { walletId: string }) {
  const t = useTranslations("sharing");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-outline self-start text-danger"
      onClick={() =>
        start(async () => {
          const result = await leaveWalletAction(walletId);
          if (result.ok) router.replace("/wallets");
        })
      }
    >
      {t("leave")}
    </button>
  );
}
