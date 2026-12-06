import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The koko shell layout.
 *
 * The workspace holds the two drawer panels. At narrow widths they become
 * overlays, and an overlay that escapes its container covers the header and
 * the command dock — the maker's clicks land on the panel instead of on the
 * button, so the command never runs. These tests read the stylesheet and
 * lock the containing block and the floating overlay in place.
 */

const CSS = readFileSync(resolve(process.cwd(), 'src/app/styles.css'), 'utf8');

/** The declarations of one rule, by selector. */
function rule(selector: string): string {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = CSS.match(pattern);
  return match ? match[2] : '';
}

describe('koko shell layout', () => {
  it('makes the workspace the containing block of the drawer panels', () => {
    // Without this, the absolutely positioned drawers resolve against the
    // body and slide over the header and the command dock.
    expect(rule('.workspace')).toMatch(/position:\s*relative/);
  });

  it('keeps the wide assistant overlay clear of the command dock', () => {
    const overlay = rule('.assistant-overlay');
    // The overlay starts below the header and the command bar, and it ends
    // above the footer.
    expect(overlay).toMatch(/inset:/);
    expect(overlay).toContain('var(--shell-header-h)');
    expect(overlay).toContain('var(--shell-commandbar-h)');
    expect(overlay).toContain('var(--shell-footer-h)');
  });

  it('drives the shell rows and the floating overlay from the same tokens', () => {
    const app = rule('.app');
    expect(app).toContain('var(--shell-header-h)');
    expect(app).toContain('var(--shell-commandbar-h)');
    expect(app).toContain('var(--shell-footer-h)');
    for (const token of ['--shell-header-h', '--shell-commandbar-h', '--shell-footer-h']) {
      expect(CSS).toMatch(new RegExp(`${token}:\\s*\\d+px`));
    }
  });

  it('gives the narrow-width drawers their bounds from the workspace, not the page', () => {
    const narrow = CSS.slice(CSS.indexOf('@media (max-width: 940px)'));
    const inspector = narrow.match(/\.inspector\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(inspector).toMatch(/position:\s*absolute/);
    // top/bottom keep the drawer inside the workspace row.
    expect(inspector).toMatch(/top:\s*0/);
    expect(inspector).toMatch(/bottom:\s*0/);
  });
});
