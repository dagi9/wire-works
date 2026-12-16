import React, { useEffect, useMemo, useState } from 'react';
import type { Command } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';
import {
  builtinLibraryEntries,
  componentParams,
  componentSpecFromEntry,
  libraryEntryMatches,
  libraryTags,
  type LibraryEntry
} from '../domain/library';
import { RECIPES, recipeById } from '../domain/recipes';
import { isComponentObject, type BeadObject, type FindingObject, type StoneObject } from '../domain/components';
import { loadPersistedLibrary, savePersistedLibrary } from './libraryStore';
import { isLibraryHydrated } from './startup';

/**
 * E26 — the component library and the technique toolbox.
 *
 * The maker's toolbox: the parts they own, the parts of the catalogue and the
 * techniques they use again and again. An entry is *parametric* — it holds the
 * numbers of a part, so what is inserted is a live object that can still be
 * edited, not a frozen shape.
 *
 * The panel is registered through the panel registry (invariant I13), so
 * `App.tsx` did not grow a new inline panel.
 */

export interface LibraryPanelProps {
  project: Project;
  selectedIds: ObjectId[];
  dispatchCommand: (command: Command) => boolean;
  /** Opens a focused insert/configuration form when the shell provides one. */
  onConfigure?: (entry: LibraryEntry) => void;
  /** Opens the custom-entry form when the shell provides one. */
  onNewEntry?: (kind?: 'stone' | 'bead' | 'finding' | 'recipe' | 'technique') => void;
}

/** The kind of an entry, readable in the list. */
export function libraryKindLabel(entry: LibraryEntry): string {
  if (entry.kind === 'technique' || entry.kind === 'recipe') return 'technique';
  return entry.kind;
}

/** The built-in entries: the findings, the beads and the techniques. */
export function builtinEntries(): LibraryEntry[] {
  const techniqueEntries: LibraryEntry[] = RECIPES.map((recipe) => ({
    id: `lib_${recipe.id}`,
    kind: 'technique',
    name: recipe.name,
    tags: [...recipe.tags, 'technique'],
    params: {},
    source: 'builtin',
    description: recipe.description,
    recipeId: recipe.id
  }));
  return [...techniqueEntries, ...builtinLibraryEntries()];
}

/** The entries the maker saved: the ones of the document and the built-ins. */
export function allEntries(project: Project): LibraryEntry[] {
  const builtin = builtinEntries();
  const user = Object.values(project.library ?? {});
  const builtinIds = new Set(builtin.map((entry) => entry.id));
  return [...builtin, ...user.filter((entry) => !builtinIds.has(entry.id))];
}

/** The kinds of component the library holds (the catalogue parts). */
const LIBRARY_COMPONENTS = ['stone', 'bead', 'finding'] as const;

/** A component the maker can save in the library. */
type LibraryComponentObject = StoneObject | BeadObject | FindingObject;

/** Is this component a part of the catalogue the maker can save? */
function isLibraryComponent(object: unknown): object is LibraryComponentObject {
  if (!object || typeof object !== 'object') return false;
  const type = (object as { type?: unknown }).type;
  return typeof type === 'string' && (LIBRARY_COMPONENTS as readonly string[]).includes(type);
}

/** Where a new component lands, so two inserts do not sit on top of each other. */
export function insertionPosition(project: Project): { x: number; y: number } {
  const count = project.objectIds.filter((id) => {
    const object = project.objects[id];
    return object && isComponentObject(object);
  }).length;
  return { x: (count % 5) * 25, y: Math.floor(count / 5) * 25 };
}

export function LibraryPanel({ project, selectedIds, dispatchCommand, onConfigure, onNewEntry }: LibraryPanelProps) {
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState<string | undefined>(undefined);
  const [restored, setRestored] = useState(false);

  const entries = useMemo(() => allEntries(project), [project.library, project.objectIds, project.objects]);
  const userEntries = useMemo(() => Object.values(project.library ?? {}), [project.library]);
  const tags = useMemo(() => libraryTags(entries), [entries]);
  const visible = useMemo(
    () => entries.filter((entry) => libraryEntryMatches(entry, search, tag ? [tag] : [])),
    [entries, search, tag]
  );

  // The library of the machine is restored once, when the panel opens. The
  // launch warm-up does it first; the panel only picks up a library that was
  // never restored (a deep link, a test or an older shell).
  useEffect(() => {
    if (restored) return;
    setRestored(true);
    if (userEntries.length > 0 || isLibraryHydrated()) return;
    void loadPersistedLibrary().then((saved) => {
      for (const entry of saved) {
        if (project.library?.[entry.id]) continue;
        dispatchCommand({
          type: 'library.add',
          projectId: project.id,
          kind: entry.kind,
          name: entry.name,
          tags: entry.tags,
          params: entry.params,
          componentKind: entry.componentKind,
          recipeId: entry.recipeId,
          description: entry.description,
          at: new Date().toISOString()
        });
      }
    });
    // The restore runs once per panel mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  // Every change of the document library is written to the machine — but only
  // after the persisted library has been restored, so a slow desktop launch
  // never writes an empty library over the maker's saved entries.
  useEffect(() => {
    if (!isLibraryHydrated()) return;
    void savePersistedLibrary(userEntries);
  }, [userEntries]);

  const now = () => new Date().toISOString();

  const insertEntry = (entry: LibraryEntry) => {
    if (onConfigure) {
      onConfigure(entry);
      return;
    }
    if (entry.recipeId) {
      const recipe = recipeById(entry.recipeId);
      if (!recipe) return;
      dispatchCommand({
        type: 'recipe.insert',
        projectId: project.id,
        recipeId: recipe.id,
        position: insertionPosition(project),
        at: now()
      });
      return;
    }
    const spec = componentSpecFromEntry(entry, {}, insertionPosition(project));
    dispatchCommand({
      type: 'component.add',
      projectId: project.id,
      spec,
      at: now()
    });
  };

  const saveSelection = () => {
    const selected = selectedIds.map((id) => project.objects[id]).filter(isLibraryComponent);
    const component = selected[0];
    if (!component) return;
    dispatchCommand({
      type: 'library.add',
      projectId: project.id,
      kind: component.type,
      name: component.name,
      tags: [component.type],
      params: componentParams(component),
      componentKind: component.type,
      description: `Saved from ${project.name}`,
      at: now()
    });
  };

  const selectedComponent = selectedIds.map((id) => project.objects[id]).find(isLibraryComponent);

  return (
    <div className="library-panel">
      <h3>Library</h3>
      <div className="library-search">
        <input
          aria-label="Search the library"
          data-testid="library-search"
          placeholder="Search parts and techniques"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="library-tags">
        <button
          className={tag === undefined ? 'active' : ''}
          onClick={() => setTag(undefined)}
          title="Show everything"
        >
          all
        </button>
        {tags.map((entryTag) => (
          <button
            key={entryTag}
            className={tag === entryTag ? 'active' : ''}
            onClick={() => setTag(tag === entryTag ? undefined : entryTag)}
          >
            {entryTag}
          </button>
        ))}
      </div>

      <div className="library-create-actions">
        <button
          className="library-save"
          data-testid="library-save-selection"
          disabled={!selectedComponent}
          title={
            selectedComponent
              ? `Save ${selectedComponent.name} in the library`
              : 'Select a stone, a bead or a finding first'
          }
          onClick={saveSelection}
        >
          {selectedComponent ? `Save “${selectedComponent.name}”` : 'Save the selected part'}
        </button>
        <button
          className="library-new"
          data-testid="library-new"
          disabled={!onNewEntry}
          title={onNewEntry ? 'Add your own part or technique preset' : 'The shell does not provide the custom-entry form'}
          onClick={() => onNewEntry?.()}
        >
          New entry…
        </button>
      </div>

      <div className="library-list" data-testid="library-list">
        {visible.length === 0 && (
          <div className="empty-note">
            <div>Nothing matches. Clear the search or choose another tag.</div>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTag(undefined);
              }}
            >
              Clear search
            </button>
          </div>
        )}
        {visible.map((entry) => (
          <div key={entry.id} className="library-entry" data-testid="library-entry" data-entry-id={entry.id}>
            <div className="library-entry-body">
              <div className="library-entry-name">
                {entry.name}
                <span className="library-kind">{libraryKindLabel(entry)}</span>
                {entry.source === 'user' && <span className="library-kind user">yours</span>}
              </div>
              {entry.description && <div className="library-entry-detail">{entry.description}</div>}
              <div className="library-entry-detail mono">{entry.tags.join(' · ')}</div>
            </div>
            <div className="library-entry-actions">
              <button title="Insert it into the piece" data-testid="library-insert" onClick={() => insertEntry(entry)}>
                Insert
              </button>
              {entry.source === 'user' && (
                <button
                  title="Remove it from the library"
                  data-testid="library-remove"
                  onClick={() =>
                    dispatchCommand({
                      type: 'library.remove',
                      projectId: project.id,
                      libraryId: entry.id,
                      at: now()
                    })
                  }
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
