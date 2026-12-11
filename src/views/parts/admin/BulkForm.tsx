"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { MessageKey } from "@/i18n/t";
import { useI18n } from "@/i18n/client";

// R2.2–R2.3: the one pattern for acting on many items of a list. Each row
// carries a <PickBox>; the bar counts what is ticked, and every action asks
// once, naming how many, before it is sent. The server reads the ids with
// `pickedIds` (src/core/platform/bulk.ts). Lists of the core and of the
// extensions (orders, invoices) use the same pair.

export type BulkAction = {
  /** The form's `action`. */
  action: string;
  label: MessageKey;
  /** The question asked before sending, with {count}. */
  ask: MessageKey;
  danger?: boolean;
};

/**
 * A row's check box. `label` names the row for a screen reader. Inside the
 * <BulkForm> it belongs to it; a row that holds forms of its own (forms do
 * not nest) sits outside and names the bulk form's `id` in `form`.
 */
export function PickBox({ id, label, form }: { id: number; label: string; form?: string }) {
  return (
    <input
      type="checkbox"
      name={`pick.${id}`}
      form={form}
      aria-label={label}
      className="size-5 shrink-0 accent-brand"
    />
  );
}

export function BulkForm({
  id,
  endpoint,
  csrf,
  hidden = {},
  actions,
  children,
}: {
  /** Needed when the rows' check boxes sit outside the form (see PickBox). */
  id?: string;
  endpoint: string;
  csrf: string;
  hidden?: Record<string, string | number>;
  actions: BulkAction[];
  /** The rows, each with a <PickBox>. */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const form = useRef<HTMLFormElement>(null);
  const [count, setCount] = useState(0);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<BulkAction | null>(null);

  // The form's own controls, including check boxes outside it that name it.
  const boxes = () =>
    [...(form.current?.elements ?? [])].filter(
      (element): element is HTMLInputElement => element instanceof HTMLInputElement && element.name.startsWith("pick."),
    );
  const recount = () => {
    const list = boxes();
    const ticked = list.filter((box) => box.checked).length;
    setCount(ticked);
    setAll(ticked > 0 && ticked === list.length);
    if (ticked === 0) setAsking(null);
  };
  // A change event bubbles from where the box is in the page, which is not always inside the form.
  useEffect(() => {
    const onChange = (event: Event) => {
      if ((event.target as HTMLInputElement | null)?.form === form.current) recount();
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  });
  const tickAll = (on: boolean) => {
    for (const box of boxes()) box.checked = on;
    recount();
  };

  return (
    <form ref={form} id={id} method="post" action={endpoint} className="flex flex-col gap-3">
      <input type="hidden" name="csrf" value={csrf} />
      {Object.entries(hidden).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-paper p-2">
        <label className="flex min-h-10 items-center gap-2 px-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-brand"
            checked={all}
            onChange={(event) => tickAll(event.target.checked)}
          />
          {t("bulk.all")}
        </label>
        <span className="text-sm text-ink-muted" aria-live="polite">
          {t("bulk.picked", { count })}
        </span>
        {asking ? (
          <span className="flex flex-wrap items-center gap-2 ms-auto">
            <span className="text-sm font-semibold">{t(asking.ask, { count })}</span>
            <button
              type="submit"
              name="action"
              value={asking.action}
              className={`btn min-h-10 px-3 text-sm ${asking.danger ? "bg-danger text-white" : "btn-primary"}`}
            >
              {t("bulk.yes")}
            </button>
            <button type="button" className="btn btn-secondary min-h-10 px-3 text-sm" onClick={() => setAsking(null)}>
              {t("admin.cancel")}
            </button>
          </span>
        ) : (
          <span className="flex flex-wrap gap-2 ms-auto">
            {actions.map((action) => (
              <button
                key={action.action}
                type="button"
                disabled={count === 0}
                onClick={() => setAsking(action)}
                className={`btn min-h-10 px-3 text-sm disabled:opacity-50 ${action.danger ? "border border-danger/30 text-danger hover:bg-danger-soft" : "btn-secondary"}`}
              >
                {t(action.label)}
              </button>
            ))}
          </span>
        )}
      </div>
      {children}
    </form>
  );
}
