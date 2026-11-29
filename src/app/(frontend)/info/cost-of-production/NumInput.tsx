'use client';

import { useEffect, useState } from 'react';

/**
 * A number box that keeps what is being typed ("1." or "") while handing the
 * parent a number. `scale` converts between what is shown and what is kept
 * (a £/acre box over a £/ha figure). Empty means 0. Something that is not
 * a number (or is negative) is not passed on, and the box shows the figure
 * in use again when it loses focus.
 */
export function NumInput({
  value,
  onChange,
  scale = 1,
  label,
  placeholder,
  className,
  digits = 2,
}: {
  value: number | null;
  onChange: (v: number) => void;
  /** Shown = kept / scale. */
  scale?: number;
  label?: string;
  placeholder?: string;
  className?: string;
  digits?: number;
}) {
  const show = (v: number | null) => (v === null || v === 0 ? '' : String(Math.round((v / scale) * 10 ** digits) / 10 ** digits));
  const [text, setText] = useState(show(value));

  // Follow the parent when it changes the figure (a new crop, a carried-over cost).
  useEffect(() => {
    const parsed = Number(text.replace(',', '.'));
    const kept = text.trim() === '' ? 0 : parsed * scale;
    if (!Number.isFinite(kept) || Math.abs(kept - (value ?? 0)) > 1e-6 * Math.max(1, Math.abs(value ?? 0))) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, scale]);

  return (
    <input
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      className={className}
      value={text}
      onBlur={() => setText(show(value))}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(',', '.'));
        if (e.target.value.trim() === '') onChange(0);
        else if (Number.isFinite(n) && n >= 0) onChange(n * scale);
      }}
    />
  );
}
