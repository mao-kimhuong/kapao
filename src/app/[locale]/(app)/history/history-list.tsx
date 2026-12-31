"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState, useTransition } from "react";
import { EmptyState } from "@/components/empty-state";
import { RecordRow } from "@/components/record-row";
import { Toast } from "@/components/toast";
import { Link, useRouter } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/dates";
import type { Transaction, TransactionFilters } from "@/server/services/transactions";
import { loadTransactions, removeTransaction, undoRemoveTransaction } from "../actions";

type Props = {
  initial: { items: Transaction[]; nextCursor: string | null };
  filters: TransactionFilters;
  filtered: boolean;
  deletedId?: string;
};

export function HistoryList({ initial, filters, filtered, deletedId }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [toast, setToast] = useState<{ message: string; undoId?: string } | null>(
    deletedId ? { message: t("history.deleted"), undoId: deletedId } : null,
  );
  const [removed, setRemoved] = useState<Record<string, Transaction>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const closeToast = useCallback(() => setToast(null), []);

  function loadMore() {
    if (!cursor) return;
    start(async () => {
      const result = await loadTransactions({ ...filters, cursor });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      setItems((prev) => [...prev, ...result.data.items]);
      setCursor(result.data.nextCursor);
    });
  }

  function remove(id: string) {
    start(async () => {
      const result = await removeTransaction(id);
      if (!result.ok) return setError(t(`errors.${result.error}`));
      const item = items.find((i) => i.id === id);
      if (item) setRemoved((prev) => ({ ...prev, [id]: item }));
      setItems((prev) => prev.filter((i) => i.id !== id));
      setToast({ message: t("history.deleted"), undoId: id });
    });
  }

  function undo(id: string) {
    setToast(null);
    start(async () => {
      const result = await undoRemoveTransaction(id);
      if (!result.ok) return setError(t(`errors.${result.error}`));
      setToast({ message: t("history.restored") });
      const item = removed[id];
      if (item) {
        // Put it back in its place: newest date first, then newest created
        setItems((prev) =>
          [...prev, item].sort(
            (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
          ),
        );
      } else {
        // Deleted on the Edit page: reload the list without the "deleted" mark
        router.replace("/history");
      }
    });
  }

  if (items.length === 0) {
    return (
      <>
        <EmptyState title={filtered ? t("history.empty") : t("history.emptyAll")} />
        {toast ? (
          <Toast
            message={toast.message}
            action={toast.undoId ? t("common.undo") : undefined}
            onAction={() => toast.undoId && undo(toast.undoId)}
            onClose={closeToast}
          />
        ) : null}
      </>
    );
  }

  const groups: { date: string; items: Transaction[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last?.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, items: [item] });
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.date}>
          <h2 className="text-sm leading-6 font-semibold text-muted">{formatLongDate(locale, g.date)}</h2>
          <ul>
            {g.items.map((r) => (
              <li key={r.id}>
                <RecordRow
                  record={r}
                  locale={locale}
                  extra={
                    <div className="flex flex-none" role="group" aria-label={t("history.actions")}>
                      <Link
                        href={`/edit/${r.id}`}
                        aria-label={t("common.edit")}
                        className="flex h-12 w-10 items-center justify-center text-muted hover:text-primary"
                      >
                        <Pencil size={18} aria-hidden />
                      </Link>
                      <button
                        type="button"
                        aria-label={t("common.delete")}
                        disabled={pending}
                        onClick={() => remove(r.id)}
                        className="flex h-12 w-10 items-center justify-center text-muted hover:text-danger"
                      >
                        <Trash2 size={18} aria-hidden />
                      </button>
                    </div>
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {cursor ? (
        <button type="button" onClick={loadMore} disabled={pending} className="btn btn-outline self-center">
          {pending ? t("common.loading") : t("common.loadMore")}
        </button>
      ) : null}
      {toast ? (
        <Toast
          message={toast.message}
          action={toast.undoId ? t("common.undo") : undefined}
          onAction={() => toast.undoId && undo(toast.undoId)}
          onClose={closeToast}
        />
      ) : null}
    </div>
  );
}
