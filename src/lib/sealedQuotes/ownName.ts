/**
 * A contractor's own name in what the customer reads before award.
 *
 * Until a price is accepted the customer sees "Contractor C", not a
 * business. On 21 Dec 2026 a message ended "Many thanks, [first name]
 * ([business name])": nothing in it was a number or an address, so
 * messageText let it through, and the name alone is enough to look the
 * business up and ring it. Of 326 contractor messages before award by then,
 * 13 were signed with a business name or a full name.
 *
 * Refused with no flag: most of these are a habit of signing off, not an
 * attempt, so it asks for a reword and counts against nobody's standing.
 * That also makes a false match cheap: the contractor is told which words
 * and rewords.
 */

/** Words that say what a business is, not which one. Dropped from the end of a business name. */
const LEGAL = new Set(['ltd', 'limited', 'limted', 'llp', 'plc', 'co', 'company', 'son', 'sons', 'and']);

/**
 * The trade, not the trader. A business name made only of these ("Paddock
 * Care Ltd", "Mowing Ltd") is not looked for: the contractor needs
 * those words to describe the job.
 */
const GENERIC = new Set([
  'the', 'and', 'of', 'agri', 'agricultural', 'agriculture', 'contracting', 'contractor', 'contractors',
  'contracts', 'services', 'service', 'paddock', 'paddocks', 'care', 'maintenance', 'landscaping',
  'landscapes', 'groundworks', 'groundwork', 'groundcare', 'grounds', 'hedge', 'hedges', 'hedging',
  'fencing', 'tree', 'trees', 'treecare', 'forestry', 'plant', 'hire', 'farm', 'farms', 'farming',
  'haulage', 'hydroseeding', 'mowing', 'topping', 'country', 'land', 'estate', 'estates', 'garden',
  'gardens', 'gardening', 'environmental', 'amenity', 'field', 'fields', 'machinery', 'equine', 'hay',
  'straw', 'bales', 'baling', 'logistics',
]);

/** Lower case, "&" as "and", punctuation as spaces, single-spaced, padded so a phrase matches whole words. */
function fold(text: string): string {
  return foldKeepCase(text).toLowerCase();
}

function foldKeepCase(text: string): string {
  const words = text
    .normalize('NFKC')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return ` ${words} `;
}

/** "Hollowfield Country Services Ltd" → "hollowfield country services"; "A M Pellow & Sons Ltd" → "a m pellow". */
function businessCore(name: string): string | null {
  const words = fold(name).trim().split(' ').filter(Boolean);
  while (words.length > 1 && LEGAL.has(words[words.length - 1])) words.pop();
  const core = words.join(' ');
  // Three letters or more: "QRX" is a name, "B" is not.
  return core.replace(/ /g, '').length >= 3 ? core : null;
}

/**
 * The surname, as it would be signed: after a first name or initial with
 * the contact's first letter ("Rob Treverton", "R. Treverton", "Robbie" for
 * Robert). Case matters on purpose: "Mark Clear" is a sign-off, "clear the
 * paddock" is not, and "Fine. Clear access" is a new sentence.
 */
function surnamePattern(contactName: string): RegExp | null {
  const words = contactName.normalize('NFKC').trim().split(/\s+/);
  if (words.length < 2) return null;
  const last = words[words.length - 1].replace(/[^\p{L}'’-]/gu, '');
  if (last.length < 3) return null;
  // Capital first letter, any case after it: "Vane-tempest" signs "Vane-Tempest".
  const rest = [...last.slice(1)]
    .map((ch) => (ch.toLowerCase() !== ch.toUpperCase() ? `[${ch.toLowerCase()}${ch.toUpperCase()}]` : `[${ch}]`))
    .join('');
  const surname = `${last[0].toUpperCase()}${rest}`;
  const initial = words[0].normalize('NFKC').charAt(0).toUpperCase();
  if (!/\p{Lu}/u.test(initial)) return null;
  // A full stop only after a lone initial: "R. Treverton", never "Fine. Clear".
  return new RegExp(`(?:^|[^\\p{L}])${initial}(?:\\.|[\\p{L}'’-]+)?\\s+${surname}(?![\\p{L}])`, 'u');
}

/**
 * The words of the contractor's own name found in `text`, or null. Checks
 * the business name (without Ltd, & Sons and the like) and the contact's
 * full name anywhere, case aside, and their surname where it is signed.
 */
export function ownNameIn(
  text: string,
  who: { businessName?: string | null; contactName?: string | null },
): string | null {
  const folded = fold(text);
  const core = who.businessName ? businessCore(who.businessName) : null;
  const firstName = fold(who.contactName ?? '').trim().split(' ')[0];
  const coreWords = core?.split(' ') ?? [];
  const distinctive = coreWords.some((w) => !GENERIC.has(w) && !LEGAL.has(w));
  if (core && distinctive && folded.includes(` ${core} `)) {
    if (coreWords.length > 1) return who.businessName!.trim();
    // One word ("Zento"): only written as a name, and not when
    // it is just the contact's first name ("Bryn").
    const hit = foldKeepCase(text).split(' ').find((w) => w.toLowerCase() === core && /^\p{Lu}/u.test(w));
    if (hit && core !== firstName) return who.businessName!.trim();
  }
  // The first two words, written as a name: "Brackley Agri Contarcts" for
  // Brackley Agri Contracts, misspelt. Capitalised, so "a little
  // tractor" is not Little Tractor Paddock Care.
  const words = coreWords;
  if (words.length >= 3 && words[0].length >= 3 && !(GENERIC.has(words[0]) && GENERIC.has(words[1]))) {
    const prefix = ` ${words[0]} ${words[1]} `;
    const cased = foldKeepCase(text);
    for (let at = cased.toLowerCase().indexOf(prefix); at >= 0; at = cased.toLowerCase().indexOf(prefix, at + 1)) {
      const found = cased.slice(at + 1, at + prefix.length - 1);
      if (/^\p{Lu}/u.test(found)) return found;
    }
  }
  const contact = who.contactName?.trim();
  if (contact && contact.includes(' ')) {
    const full = fold(contact).trim();
    if (full.includes(' ') && folded.includes(` ${full} `)) return contact;
    const sign = surnamePattern(contact);
    const m = sign && text.normalize('NFKC').match(sign);
    if (m) return m[0].replace(/^[^\p{L}]+/u, '').trim();
  }
  return null;
}

/**
 * A name sent in pieces: "Many thanks, Jo (Hollowfield" then "Country
 * Services)". Found only when it spans into the new message, so a name in
 * an older message (sent before this check) does not block every reply.
 */
export function ownNameAcross(
  text: string,
  recent: string[],
  who: { businessName?: string | null; contactName?: string | null },
): string | null {
  const alone = ownNameIn(text, who);
  if (alone || recent.length === 0) return alone;
  const before = recent.join(' ');
  if (ownNameIn(before, who)) return null;
  return ownNameIn(`${before} ${text}`, who);
}

/** The sentence for a message or price note before award that names the contractor. */
export function ownNameRefusal(found: string): string {
  return `Please take your name out (“${found}”). The customer sees you as a lettered contractor until they accept your price, and then we pass your details on.`;
}
