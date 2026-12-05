import type { WeaveDraft } from './types';

/**
 * Parse a draft from the compact command-line form:
 *
 *   threading=1,2,3,4 tieup=1:AB,2:B,3:A,4:B treadling=A,B,A,B
 *
 * Shaft numbers are 1-based on the command line (as in traditional weaving
 * notation) and converted to 0-based internally.
 */
export function parseDraft(text: string): WeaveDraft {
  const fields = new Map<string, string>();
  for (const token of text.trim().split(/\s+/)) {
    if (!token) continue;
    const eq = token.indexOf('=');
    if (eq <= 0) throw new Error(`Draft field must be key=value: ${token}`);
    fields.set(token.slice(0, eq).toLowerCase(), token.slice(eq + 1));
  }

  const threadingText = fields.get('threading');
  const tieUpText = fields.get('tieup');
  const treadlingText = fields.get('treadling');
  if (!threadingText) throw new Error('Draft needs threading=...');
  if (!tieUpText) throw new Error('Draft needs tieup=...');
  if (!treadlingText) throw new Error('Draft needs treadling=...');

  const threading = threadingText.split(',').map((part) => {
    const shaft = Number(part.trim());
    if (!Number.isInteger(shaft) || shaft < 1) throw new Error(`Draft threading needs shaft numbers from 1: ${part}`);
    return shaft - 1;
  });

  const tieUp: Record<string, string[]> = {};
  for (const entry of tieUpText.split(',')) {
    const colon = entry.indexOf(':');
    if (colon <= 0) throw new Error(`Draft tie-up entry must be shaft:letters: ${entry}`);
    const shaft = Number(entry.slice(0, colon).trim());
    if (!Number.isInteger(shaft) || shaft < 1) throw new Error(`Draft tie-up shaft must be a number from 1: ${entry}`);
    const letters = entry
      .slice(colon + 1)
      .trim()
      .split('')
      .map((c) => c.toUpperCase())
      .filter((c) => c.length === 1);
    if (letters.length === 0) throw new Error(`Draft tie-up entry has no treadle letters: ${entry}`);
    tieUp[String(shaft - 1)] = letters;
  }

  const treadling = treadlingText.split(',').map((part) => {
    const letter = part.trim().toUpperCase();
    if (!/^[A-Z]+$/.test(letter)) throw new Error(`Draft treadling needs letters: ${part}`);
    return letter;
  });

  return { threading, tieUp, treadling };
}

/** Render a draft back into the compact command-line form. */
export function formatDraft(draft: WeaveDraft): string {
  const threading = draft.threading.map((shaft) => shaft + 1).join(',');
  const tieUp = Object.keys(draft.tieUp)
    .map(Number)
    .sort((a, b) => a - b)
    .map((shaft) => `${shaft + 1}:${draft.tieUp[String(shaft)].join('')}`)
    .join(',');
  const treadling = draft.treadling.join(',');
  return `threading=${threading} tieup=${tieUp} treadling=${treadling}`;
}
