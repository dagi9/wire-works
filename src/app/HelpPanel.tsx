import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HELP_SECTIONS, SHORTCUT_ROWS, type GuideAction, type GuideEntry, type HelpTabId } from './helpContent';

export interface HelpPanelProps {
  initialTab?: HelpTabId;
  onClose: () => void;
  onGuideAction: (action: GuideAction) => void;
}

const entryMatches = (entry: GuideEntry, query: string) => {
  const haystack = [entry.id, entry.title, entry.body, ...(entry.bullets ?? []), ...(entry.actions?.map((action) => action.label) ?? [])]
    .join(' ')
    .toLowerCase();
  return query.split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
};

function ActionButtons({ entry, onGuideAction }: { entry: GuideEntry; onGuideAction: (action: GuideAction) => void }) {
  if (!entry.actions?.length) return null;
  return (
    <div className="help-actions" aria-label={`Actions for ${entry.title}`}>
      {entry.actions.map((action) => (
        <button key={`${action.target}-${action.label}`} type="button" onClick={() => onGuideAction(action)}>Try it: {action.label}</button>
      ))}
    </div>
  );
}

function EntryCard({ entry, onGuideAction }: { entry: GuideEntry; onGuideAction: (action: GuideAction) => void }) {
  return (
    <article className="help-entry">
      <h3>{entry.title}</h3>
      <p>{entry.body}</p>
      {entry.bullets && (
        <ul>
          {entry.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
        </ul>
      )}
      {entry.warning && <div className="help-warning"><strong>Before you commit:</strong> {entry.warning}</div>}
      <ActionButtons entry={entry} onGuideAction={onGuideAction} />
    </article>
  );
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function focusableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true'
  );
}

function useOverlayFocusTrap(containerRef: React.RefObject<HTMLElement | null>, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFirst = () => {
      const items = focusableElements(container);
      (items[0] ?? container).focus();
    };
    focusFirst();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableElements(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!container.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (previous?.isConnected) previous.focus();
    };
  }, [containerRef]);
}

function WorkspaceOverlay({ children }: { children: React.ReactNode }): React.ReactElement {
  const host = typeof document === 'undefined'
    ? null
    : document.getElementById('workspace-overlay-host') ?? document.querySelector('.workspace');
  return host ? <>{createPortal(children, host)}</> : <>{children}</>;
}

export function HelpPanel({ initialTab = 'quick-start', onClose, onGuideAction }: HelpPanelProps) {
  const [activeTab, setActiveTab] = useState<HelpTabId>(initialTab);
  const [query, setQuery] = useState('');
  const [quickStep, setQuickStep] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const normalizedQuery = query.trim().toLowerCase();

  useOverlayFocusTrap(overlayRef, onClose);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    return HELP_SECTIONS.flatMap((section) =>
      section.entries.filter((entry) => entryMatches(entry, normalizedQuery)).map((entry) => ({ section: section.label, entry }))
    );
  }, [normalizedQuery]);

  const shortcutMatches = useMemo(() => {
    if (!normalizedQuery) return SHORTCUT_ROWS;
    return SHORTCUT_ROWS.filter(([key, description]) => `${key} ${description}`.toLowerCase().includes(normalizedQuery));
  }, [normalizedQuery]);

  const activeSection = HELP_SECTIONS.find((section) => section.id === activeTab) ?? HELP_SECTIONS[0];
  const quickStart = HELP_SECTIONS.find((section) => section.id === 'quick-start')!;
  const activeQuickStep = quickStart.entries[Math.min(quickStep, quickStart.entries.length - 1)];

  const triggerAction = (action: GuideAction) => {
    onGuideAction(action);
  };

  const renderSearch = () => (
    <>
      <div className="help-result-count">{searchResults.length} matching {searchResults.length === 1 ? 'entry' : 'entries'}</div>
      {searchResults.length === 0 ? (
        <div className="help-empty">No guide entries match “{query.trim()}”. Try “strand”, “SVG”, “fillet”, “export”, or “material”.</div>
      ) : (
        searchResults.map(({ section, entry }) => (
          <section key={`${section}-${entry.id}`}>
            <div className="help-result-section">{section}</div>
            <EntryCard entry={entry} onGuideAction={triggerAction} />
          </section>
        ))
      )}
      {shortcutMatches.length > 0 && (
        <section>
          <div className="help-result-section">Shortcuts</div>
          <div className="help-shortcut-grid">
            {shortcutMatches.map(([key, description]) => (
              <React.Fragment key={`${key}-${description}`}><kbd>{key}</kbd><span>{description}</span></React.Fragment>
            ))}
          </div>
        </section>
      )}
    </>
  );

  const renderShortcuts = () => (
    <div className="help-entry">
      <h3>Keyboard shortcuts</h3>
      <p>{activeSection.intro}</p>
      <div className="help-shortcut-grid">
        {SHORTCUT_ROWS.map(([key, description]) => (
          <React.Fragment key={`${key}-${description}`}><kbd>{key}</kbd><span>{description}</span></React.Fragment>
        ))}
      </div>
      <div className="help-note">Guides are placed with Guide V / Guide H. Right-click a guide to remove it.</div>
    </div>
  );

  const renderQuickStart = () => (
    <div className="help-quickstart">
      <div className="help-progress" aria-label={`Step ${quickStep + 1} of ${quickStart.entries.length}`}>
        {quickStart.entries.map((entry, index) => (
          <button
            key={entry.id}
            className={index === quickStep ? 'active' : index < quickStep ? 'done' : ''}
            onClick={() => setQuickStep(index)}
            aria-label={`Step ${index + 1}: ${entry.title}`}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <EntryCard entry={activeQuickStep} onGuideAction={triggerAction} />
      <div className="help-step-controls">
        <button type="button" onClick={() => setQuickStep((step) => Math.max(0, step - 1))} disabled={quickStep === 0}>← Back</button>
        <span>{quickStep + 1} of {quickStart.entries.length}</span>
        {quickStep < quickStart.entries.length - 1 ? (
          <button type="button" className="primary" onClick={() => setQuickStep((step) => Math.min(quickStart.entries.length - 1, step + 1))}>Next →</button>
        ) : (
          <button type="button" className="primary" onClick={onClose}>Finish</button>
        )}
      </div>
      <p className="help-small">Try it opens the matching form or panel with example values. Nothing changes until you confirm the form.</p>
    </div>
  );

  return (
    <WorkspaceOverlay>
      <div ref={overlayRef} className="help-overlay" role="dialog" aria-modal="true" aria-label="koko wire works guide" onClick={onClose} tabIndex={-1}>
        <div className="help-panel" onClick={(event) => event.stopPropagation()}>
          <div className="help-head">
            <div>
              <div className="help-kicker">Embedded guide</div>
              <h2>Learn koko wire works in five minutes</h2>
            </div>
            <button ref={closeRef} type="button" className="help-close" onClick={onClose} aria-label="Close guide">Close</button>
          </div>
          <div className="help-search-row">
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the guide — try ‘fillet’, ‘SVG’, ‘strand’…"
              aria-label="Search guide"
            />
            {query && <button type="button" onClick={() => { setQuery(''); searchRef.current?.focus(); }}>Clear</button>}
          </div>
          <div className="help-body">
            <nav className="help-tabs" aria-label="Guide sections">
              {HELP_SECTIONS.map((section) => (
                <button key={section.id} type="button" className={activeTab === section.id && !normalizedQuery ? 'active' : ''} onClick={() => { setActiveTab(section.id); setQuery(''); }}>
                  {section.label}
                </button>
              ))}
            </nav>
            <main className="help-content">
              {normalizedQuery ? (
                renderSearch()
              ) : activeTab === 'quick-start' ? (
                renderQuickStart()
              ) : activeTab === 'shortcuts' ? (
                renderShortcuts()
              ) : (
                <>
                  <div className="help-section-intro">{activeSection.intro}</div>
                  {activeSection.entries.map((entry) => <EntryCard key={entry.id} entry={entry} onGuideAction={triggerAction} />)}
                </>
              )}
            </main>
          </div>
        </div>
      </div>
    </WorkspaceOverlay>
  );
}
