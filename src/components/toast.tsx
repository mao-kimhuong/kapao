"use client";

import { useEffect } from "react";

/** A short message above the bottom bar, with an optional action (Undo). */
export function Toast({
  message,
  action,
  onAction,
  onClose,
  duration = 8000,
}: {
  message: string;
  action?: string;
  onAction?: () => void;
  onClose: () => void;
  duration?: number;
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose, message]);
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[10px] bg-text px-4 py-2 text-bg shadow-lg lg:bottom-8"
    >
      <span>{message}</span>
      {action ? (
        <button type="button" onClick={onAction} className="min-h-12 px-2 font-semibold text-primary-soft underline-offset-4 hover:underline">
          {action}
        </button>
      ) : null}
    </div>
  );
}
