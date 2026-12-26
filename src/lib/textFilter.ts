/**
 * The matching behind the on-page search boxes (services, notes, weeds).
 *
 * Every word typed must start a word in the text, after a light trim of the
 * common endings so "fence" finds "fencing" and "docks" finds "dock".
 * Matching at the start of a word matters: anywhere-in-the-word would have
 * "dock" find every page that says "paddock".
 */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** "fencing" and "fence" → "fenc"; short words are left alone. */
export function stem(word: string): string {
  const cut = word.replace(/(ing|es|e|s)$/, '');
  return cut.length >= 3 ? cut : word;
}

export function matchesQuery(query: string, text: string): boolean {
  const wanted = words(query).map(stem);
  if (wanted.length === 0) return true;
  const have = words(text);
  return wanted.every((w) => have.some((h) => h.startsWith(w)));
}
