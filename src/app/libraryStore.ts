import type { LibraryEntry } from '../domain/library';
import { LIBRARY_KEY, LibraryStorage, parseLibrary, serializeLibrary } from '../platform/libraryStorage';
import { getDesktopBridge } from '../desktop/updateBridge';

/**
 * E26 — the library of the maker, outside the document.
 *
 * The document holds the library of the piece (so a saved file carries the
 * parts the maker used), and the app keeps a copy in the user-data folder (or
 * in `localStorage` in the browser) so the toolbox is there in every new
 * document.
 */

/** The browser storage — the fallback when the app runs without the desktop. */
function browserStorage(): LibraryStorage {
  return new LibraryStorage(window.localStorage, LIBRARY_KEY);
}

/** Read the library the maker saved on this machine. */
export async function loadPersistedLibrary(): Promise<LibraryEntry[]> {
  const bridge = getDesktopBridge();
  if (bridge?.library) {
    try {
      const payload = await bridge.library.load();
      return parseLibrary(JSON.stringify(payload ?? { entries: [] }));
    } catch {
      return [];
    }
  }
  try {
    return browserStorage().load();
  } catch {
    return [];
  }
}

/** Write the library the maker saved on this machine. */
export async function savePersistedLibrary(entries: LibraryEntry[]): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge?.library) {
    try {
      await bridge.library.save({ version: 1, entries });
      return;
    } catch {
      // The desktop write failed — fall through to the browser copy.
    }
  }
  try {
    browserStorage().save(entries);
  } catch {
    // A full or blocked storage must not break the app.
  }
}

/** The serialised library, for the tests and for the export. */
export function libraryToJson(entries: LibraryEntry[]): string {
  return serializeLibrary(entries);
}
