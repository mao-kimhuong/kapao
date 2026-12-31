"use client";

import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { copyBudgetsAction } from "../actions";

export function CopyBudgetsButton({ from, to, label }: { from: string; to: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-outline self-start"
      onClick={() =>
        start(async () => {
          await copyBudgetsAction(from, to);
          router.refresh();
        })
      }
    >
      {label}
    </button>
  );
}
