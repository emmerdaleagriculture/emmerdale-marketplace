'use client';

import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { matchesQuery } from '@/lib/textFilter';
import css from './find.module.css';

export type FilterItem = {
  id: string;
  /** What the box searches: the name and any words people use for it. */
  text: string;
  /** The rendered row, so each page keeps its own look. */
  node: ReactNode;
};

/**
 * A search box over a list that is already on the page. Every row is in the
 * server HTML, so the links are there for a crawler and without JavaScript;
 * typing only hides the ones that don't match.
 */
export function FilterList({
  label,
  placeholder,
  items,
  listClassName,
  onlyWhenTyped = false,
  none,
  describe,
}: {
  label: string;
  placeholder: string;
  items: FilterItem[];
  listClassName?: string;
  /** Show nothing until something is typed (the page lists them elsewhere). */
  onlyWhenTyped?: boolean;
  /** Said when nothing matches. */
  none: string;
  /** On no match, offer the job form with what they typed already in it. */
  describe?: { label: string; src: string };
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const typed = query.trim();
  const shown = onlyWhenTyped && !typed ? [] : items.filter((i) => matchesQuery(query, i.text));

  return (
    <div className={css.find} role="search">
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="search"
        className={css.input}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={80}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className={css.status} aria-live="polite">
        {typed && shown.length > 0 && `${shown.length} found`}
      </p>
      {typed && shown.length === 0 && (
        <p className={css.none}>
          {none}{' '}
          {describe && (
            <Link href={`/start?${new URLSearchParams({ job: typed, src: describe.src })}`} prefetch={false}>
              {describe.label}
            </Link>
          )}
        </p>
      )}
      {shown.length > 0 && (
        <ul className={listClassName ?? css.results}>
          {shown.map((i) => (
            <li key={i.id}>{i.node}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
