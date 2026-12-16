import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP_DIR = resolve(process.cwd(), 'src/app');
const ENTRY = readFileSync(resolve(APP_DIR, 'styles.css'), 'utf8');
const IMPORTS = [...ENTRY.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
const CSS = IMPORTS.map((file) => readFileSync(resolve(APP_DIR, file), 'utf8')).join('\n');

function rule(selector: string): string {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = CSS.match(pattern);
  return match ? match[2] : '';
}

describe('koko shell layout', () => {
  it('makes the workspace the containing block of the drawer panels', () => {
    expect(rule('.workspace')).toMatch(/position:\s*relative/);
  });

  it('keeps the wide assistant overlay inside the workspace', () => {
    const overlay = rule('.assistant-overlay');
    expect(overlay).toMatch(/position:\s*absolute/);
    expect(overlay).toMatch(/inset:\s*12px/);
  });

  it('drives the three shell rows from the header and footer tokens only', () => {
    const app = rule('.app');
    expect(app).toContain('var(--shell-header-h)');
    expect(app).toContain('minmax(0, 1fr)');
    expect(app).toContain('var(--shell-footer-h)');
    expect(CSS).toMatch(/--shell-header-h:\s*\d+px/);
    expect(CSS).toMatch(/--shell-footer-h:\s*\d+px/);
    expect(CSS).not.toContain('--shell-commandbar-h');
  });

  it('keeps narrow drawers clear of the floating canvas controls', () => {
    const narrow = CSS.slice(CSS.indexOf('@media (max-width: 940px)'));
    const drawers = narrow.match(/\.sidebar,\s*\.inspector\s*\{([^}]*)\}/)?.[1] ?? '';
    const controls = narrow.match(/\.viewport-tools,\s*\.canvas-tool-rail\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(drawers).toMatch(/position:\s*absolute/);
    expect(drawers).toMatch(/top:\s*72px/);
    expect(drawers).toMatch(/bottom:\s*0/);
    expect(drawers).toMatch(/width:\s*min\(280px,\s*32vw\)/);
    expect(controls).toMatch(/z-index:\s*25/);
  });

  it('closes narrow drawers without leaving an overlay over the canvas', () => {
    const narrow = CSS.slice(CSS.indexOf('@media (max-width: 940px)'));
    const closed = narrow.match(/\.workspace\.left-closed\s+\.sidebar,\s*\.workspace\.right-closed\s+\.inspector\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(closed).toMatch(/display:\s*none/);
  });

  it('leaves a usable canvas between open narrow drawers', () => {
    const drawerWidth = (width: number) => Math.min(280, width * 0.32);
    expect(900 - drawerWidth(900) * 2).toBeGreaterThanOrEqual(320);
    expect(678 - drawerWidth(678) * 2).toBeGreaterThanOrEqual(230);
  });
});
