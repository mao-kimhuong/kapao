"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { CategoryIcon, categoryName, ICONS } from "@/components/category-icon";
import { useRouter } from "@/i18n/navigation";
import type { Category } from "@/server/services/categories";
import { archiveCategory, removeCategoryAction, saveCategory } from "../../actions";

const ICON_NAMES = Object.keys(ICONS);

function IconPicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-muted">{label}</legend>
      <div className="grid grid-cols-6 gap-1 sm:grid-cols-10">
        {ICON_NAMES.map((name, i) => (
          <button
            key={name}
            type="button"
            aria-label={`${label} ${i + 1}`}
            aria-pressed={value === name}
            onClick={() => onChange(name)}
            className={`flex h-12 items-center justify-center rounded-[10px] border-2 ${
              value === name ? "border-primary bg-primary-soft text-primary" : "border-transparent text-text"
            }`}
          >
            <CategoryIcon name={name} size={20} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Editor({
  initial,
  submitLabel,
  onSave,
  pending,
}: {
  initial: { name: string; icon: string };
  submitLabel: string;
  onSave: (v: { name: string; icon: string }) => void;
  pending: boolean;
}) {
  const t = useTranslations("categories");
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ name, icon });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">{t("name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} className="field" />
      </label>
      <IconPicker value={icon} onChange={setIcon} label={t("icon")} />
      <button type="submit" disabled={pending} className="btn btn-primary">
        {submitLabel}
      </button>
    </form>
  );
}

export function CategoryManager({ categories }: { categories: Category[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [type, setType] = useState<"expense" | "income">("expense");
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);

  function act(fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, done?: (data: unknown) => void) {
    setMessage(null);
    start(async () => {
      const result = await fn();
      if (!result.ok) return setMessage({ ok: false, text: t(`errors.${result.error as "generic"}`) });
      done?.(result.data);
      router.refresh();
    });
  }

  const shown = categories.filter((c) => c.type === type);
  const active = shown.filter((c) => !c.archived);
  const archived = shown.filter((c) => c.archived);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface p-1">
        {(["expense", "income"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={type === k}
            onClick={() => setType(k)}
            className={`h-12 rounded-[10px] font-semibold ${type === k ? "bg-primary text-on-primary" : "text-text"}`}
          >
            {t(`categories.${k}`)}
          </button>
        ))}
      </div>

      <ul>
        {active.map((c) => (
          <li key={c.id} className="border-b border-border py-2">
            <div className="flex min-h-12 items-center gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[10px] bg-surface">
                <CategoryIcon name={c.icon} />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{categoryName(locale, c)}</span>
              {c.system ? (
                <span className="text-sm text-muted">{t("categories.system")}</span>
              ) : (
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="min-h-12 px-2 font-semibold text-primary"
                    onClick={() => setEditing(editing === c.id ? null : c.id)}
                    aria-expanded={editing === c.id}
                  >
                    {t("common.edit")}
                  </button>
                  <button
                    type="button"
                    className="min-h-12 px-2 font-semibold text-danger"
                    disabled={pending}
                    onClick={() =>
                      act(
                        () => removeCategoryAction(c.id),
                        (d) =>
                          setMessage({
                            ok: true,
                            text: t(d === "archived" ? "categories.removedArchived" : "categories.removed"),
                          }),
                      )
                    }
                  >
                    {t("common.remove")}
                  </button>
                </div>
              )}
            </div>
            {editing === c.id ? (
              <div className="pt-2">
                <Editor
                  initial={{ name: c.nameEn, icon: c.icon }}
                  submitLabel={t("common.save")}
                  pending={pending}
                  onSave={(v) => act(() => saveCategory(v, c.id), () => setEditing(null))}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <p role="status" aria-live="polite" className={message?.ok === false ? "text-danger" : "text-success"}>
        {message?.text}
      </p>

      <section className="flex flex-col gap-2 rounded-[16px] bg-surface p-4">
        <h2 className="font-semibold">{t("categories.add")}</h2>
        <Editor
          key={`${type}-${formKey}`}
          initial={{ name: "", icon: "circle" }}
          submitLabel={t("categories.add")}
          pending={pending}
          onSave={(v) => act(() => saveCategory({ ...v, type }), () => setFormKey((k) => k + 1))}
        />
      </section>

      {archived.length > 0 ? (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("categories.archivedList")}</summary>
          <ul>
            {archived.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-3 border-b border-border">
                <CategoryIcon name={c.icon} />
                <span className="min-w-0 flex-1 truncate">{categoryName(locale, c)}</span>
                <button
                  type="button"
                  className="min-h-12 px-2 font-semibold text-primary"
                  disabled={pending}
                  onClick={() => act(() => archiveCategory(c.id, false))}
                >
                  {t("common.restore")}
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
