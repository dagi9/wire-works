import type { LibraryEntry } from '../domain/library';
import { validateLibraryEntry } from '../domain/library';
import type { KeyValueStorage } from './config';

/**
 * E26 — the library on disk.
 *
 * The maker's own parts have to survive a restart of the app. The desktop
 * build keeps them in `library.json` next to the other user data (the Electron
 * side reads and writes the file); the browser build falls back to
 * `localStorage`, so the panel works in both.
 *
 * The file is plain JSON and only holds *numbers* — an entry is a parametric
 * description of a part, not a frozen shape.
 */

/** The key of the library in the browser storage. */
export const LIBRARY_KEY = 'wireworks.library.v1';

/** The version of the library file. */
export const LIBRARY_FILE_VERSION = 1;

/** The shape of the library file. */
export interface LibraryFile {
  version: number;
  entries: LibraryEntry[];
}

/** Serialise the entries of the library. */
export function serializeLibrary(entries: LibraryEntry[]): string {
  const file: LibraryFile = { version: LIBRARY_FILE_VERSION, entries };
  return JSON.stringify(file, null, 2);
}

/**
 * Read the entries of a library file.
 *
 * A broken file is not a reason to crash the app: the entries that can be
 * read are kept, the rest are dropped. The caller can save the result to
 * repair the file.
 */
export function parseLibrary(json: string): LibraryEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object') return [];
  const raw = (parsed as { entries?: unknown }).entries;
  if (!Array.isArray(raw)) return [];
  const entries: LibraryEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as LibraryEntry;
    if (typeof entry.id !== 'string' || !entry.id) continue;
    if (seen.has(entry.id)) continue;
    try {
      validateLibraryEntry(entry);
    } catch {
      continue;
    }
    seen.add(entry.id);
    entries.push(entry);
  }
  return entries;
}

/**
 * The library of the browser build: a key-value storage that holds the whole
 * file as one string.
 */
export class LibraryStorage {
  constructor(
    private storage: KeyValueStorage,
    private key = LIBRARY_KEY
  ) {}

  /** The entries of the library; an unreadable file reads as an empty library. */
  load(): LibraryEntry[] {
    const raw = this.storage.getItem(this.key);
    if (!raw) return [];
    return parseLibrary(raw);
  }

  /** Write the entries of the library. */
  save(entries: LibraryEntry[]): void {
    this.storage.setItem(this.key, serializeLibrary(entries));
  }

  /** Empty the library. */
  clear(): void {
    this.storage.removeItem(this.key);
  }
}
