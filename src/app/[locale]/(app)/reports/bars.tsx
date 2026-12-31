"use client";

import { useState } from "react";

export type Bar = { key: string; label: string; value: string; height: number };

/**
 * Simple spending bars (CSS, no chart library). Tapping a bar shows its
 * date and amount; each bar is a button with the same text for screen readers.
 */
export function Bars({ bars, axis, initial }: { bars: Bar[]; axis: string[]; initial: string | null }) {
  const [picked, setPicked] = useState(initial);
  const current = bars.find((b) => b.key === picked);
  return (
    <div>
      <div aria-live="polite" className="min-h-[26px] text-right font-semibold text-primary">
        {current ? current.value : null}
      </div>
      <div
        className="mt-2 grid h-24 border-b border-border-strong"
        style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
      >
        {bars.map((b) => (
          <button
            key={b.key}
            type="button"
            aria-label={b.value}
            aria-pressed={b.key === picked}
            onClick={() => setPicked(b.key)}
            className="flex h-24 items-end px-px"
          >
            <span
              className={`block w-full rounded-t-[3px] ${b.key === picked ? "bg-primary" : "bg-bar"}`}
              style={{ height: `${Math.max(b.height, b.height > 0 ? 2 : 0)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="flex justify-between text-sm leading-6 text-muted">
        {axis.map((a, i) => (
          <span key={`${a}-${i}`}>{a}</span>
        ))}
      </div>
    </div>
  );
}
