import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeSourceText, readSourceText } from './source-text';

const APP_DIR = resolve(process.cwd(), 'src/app');
const ENTRY = readSourceText(resolve(APP_DIR, 'styles.css'));
const IMPORTS = [...ENTRY.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
const STYLE_FILES = ['tokens.css', 'base.css', 'components.css', 'shell.css'];
const EXPECTED_ENTRY = "@import './styles/tokens.css';\n@import './styles/base.css';\n@import './styles/components.css';\n@import './styles/shell.css';";
const CSS = STYLE_FILES.map((file) => readSourceText(resolve(APP_DIR, 'styles', file))).join('\n');

function declarations(css: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of css.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;]+);/g)) {
    values.set(match[1], match[2].trim());
  }
  return values;
}

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = hex.match(/^#([0-9a-f]{6})$/i);
  if (!match) throw new Error(`Expected a six-digit hex colour, received ${hex}`);
  const value = Number.parseInt(match[1], 16);
  return 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
}

function contrast(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe('koko visual foundation', () => {
  it('normalises CRLF source text without masking content changes', () => {
    const crlfEntry = EXPECTED_ENTRY.replace(/\n/g, '\r\n');
    expect(normalizeSourceText(crlfEntry)).toBe(EXPECTED_ENTRY);
    expect(normalizeSourceText(crlfEntry.replace('./styles/shell.css', './styles/changed.css'))).not.toBe(EXPECTED_ENTRY);
  });

  it('keeps styles.css as the single ordered entry point', () => {
    expect(ENTRY.trim()).toBe(EXPECTED_ENTRY);
    expect(IMPORTS).toEqual(['./styles/tokens.css', './styles/base.css', './styles/components.css', './styles/shell.css']);
  });

  it('defines every referenced CSS variable', () => {
    const declared = new Set(declarations(CSS).keys());
    const referenced = new Set([...CSS.matchAll(/var\((--[A-Za-z0-9_-]+)/g)].map((match) => match[1]));
    expect([...referenced].filter((name) => !declared.has(name))).toEqual([]);
  });

  it('uses the approved dark semantic palette and preserves legacy aliases', () => {
    const values = declarations(CSS);
    expect(values.get('--color-canvas')).toBe('#0a0e10');
    expect(values.get('--color-surface-0')).toBe('#101517');
    expect(values.get('--color-surface-1')).toBe('#161c1f');
    expect(values.get('--color-surface-2')).toBe('#1d2528');
    expect(values.get('--color-surface-3')).toBe('#273135');
    expect(values.get('--color-border')).toBe('#334044');
    expect(values.get('--color-border-strong')).toBe('#64767a');
    expect(values.get('--color-text')).toBe('#f3f6f4');
    expect(values.get('--color-text-muted')).toBe('#b6c2bf');
    expect(values.get('--color-accent')).toBe('#50d3c1');
    expect(values.get('--color-brand-pink')).toBe('#f06c87');
    expect(values.get('--color-selection')).toBe('#f4c95d');
    expect(values.get('--color-danger')).toBe('#ff7380');
    expect(values.get('--color-grid-minor')).toBe('#202b2e');
    expect(values.get('--color-grid-major')).toBe('#334145');
    expect(values.get('--color-grid-axis')).toBe('#4d827c');
    expect(values.get('--border-control')).toBe('var(--color-border-strong)');
    expect(values.get('--input-bg')).toBe('var(--color-input-bg)');
    expect(values.get('--dialog-surface')).toBe('var(--color-surface-1)');
    expect(values.get('--bg')).toBe('var(--color-surface-0)');
    expect(values.get('--surface')).toBe('var(--color-surface-1)');
    expect(values.get('--surface-raised')).toBe('var(--color-surface-2)');
    expect(values.get('--line')).toBe('var(--color-border)');
    expect(values.get('--text')).toBe('var(--color-text)');
    expect(values.get('--muted')).toBe('var(--color-text-muted)');
    expect(values.get('--accent')).toBe('var(--color-accent)');
    expect(values.get('--accent-strong')).toBe('var(--color-accent-hover)');
    expect(values.get('--pink')).toBe('var(--color-brand-pink)');
    expect(values.get('--danger')).toBe('var(--color-danger)');
  });

  it('gives controls at least 3:1 boundaries against their own surfaces', () => {
    const values = declarations(CSS);
    const control = values.get('--border-control');
    const strong = values.get('--color-border-strong');
    expect(control).toBe('var(--color-border-strong)');
    expect(contrast(strong ?? '', values.get('--color-input-bg') ?? '')).toBeGreaterThanOrEqual(3);
    expect(contrast(strong ?? '', values.get('--color-surface-2') ?? '')).toBeGreaterThanOrEqual(3);
    expect(contrast(strong ?? '', values.get('--color-surface-1') ?? '')).toBeGreaterThanOrEqual(3);
  });

  it('uses one compact row primitive with existing row variants', () => {
    expect(CSS).toContain('.compact-row');
    expect(CSS).toContain('.relation-row');
    expect(CSS).toContain('.group-row');
    expect(CSS).toContain('.library-entry');
    expect(CSS).toContain('.design-health-item');
    expect(CSS).toContain('.jig-peg');
    expect(CSS).toContain('.tree-button');
  });

  it('removes the dead command-dock contract and undefined legacy references', () => {
    expect(CSS).not.toContain('--shell-commandbar-h');
    expect(CSS).not.toContain('.commandbar');
    expect(CSS).not.toContain('.command-input');
    expect(CSS).not.toMatch(/var\(--border\)/);
    expect(CSS).toContain('--input-bg: var(--color-input-bg)');
  });

  it('styles severity-coded footer and save states', () => {
    expect(CSS).toMatch(/\.statusbar\s+\[data-severity="success"\][^{]*\{[^}]*color:\s*var\(--color-success\)/);
    expect(CSS).toMatch(/\.statusbar\s+\[data-severity="warning"\][^{]*\{[^}]*color:\s*var\(--color-warning\)/);
    expect(CSS).toMatch(/\.statusbar\s+\[data-severity="danger"\][^{]*\{[^}]*color:\s*var\(--color-danger\)/);
    expect(CSS).toMatch(/\.autosave-status\[data-state="saved"\][^{]*\{[^}]*color:\s*var\(--color-success\)/);
  });

  it('keeps Weave selected states on the selection token', () => {
    const weave = readSourceText(resolve(APP_DIR, 'panels/weavePanel.tsx'));
    expect(weave).not.toContain('var(--accent)');
    expect(weave).toContain('var(--color-selection)');
  });

  it('styles the protected splash wordmark with its actual markup', () => {
    const splash = readSourceText(resolve(process.cwd(), 'public/splash.html'));
    expect(splash).toContain('koko <span>wire works</span>');
    expect(splash).toContain('aria-live="polite"');
    expect(splash).toContain('.wordmark span');
    expect(splash).not.toContain('.wordmark .first');
    expect(splash).not.toContain('.wordmark .rest');
  });

  it('keeps viewport colors and handle boundaries on semantic tokens', () => {
    const viewport = readSourceText(resolve(APP_DIR, 'Viewport3D.tsx'));
    expect(viewport).toContain("read('--color-canvas')");
    expect(viewport).toContain("read('--color-grid-major')");
    expect(viewport).toContain("read('--color-grid-minor')");
    expect(viewport).toContain("read('--color-selection')");
    expect(viewport).not.toMatch(/#[0-9a-f]{6}\b/i);

    const handlePoint = CSS.match(/\.handle-point[^{]*\{([^}]*)\}/)?.[1] ?? '';
    expect(handlePoint).toContain('stroke: var(--color-border-strong)');
    expect(handlePoint).not.toContain('--color-brand-pink-soft');
  });

  it('keeps inspector numeric values wide enough to render legibly', () => {
    const numGrid = CSS.match(/\.num-grid\s*\{([^}]*)\}/)?.[1] ?? '';
    const numField = CSS.match(/\.num-field\s*\{([^}]*)\}/)?.[1] ?? '';
    const numInput = CSS.match(/\.num-field input\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(numGrid).toContain('grid-template-columns: repeat(auto-fit, minmax(8.25rem, 1fr))');
    expect(numField).toContain('grid-template-columns: minmax(2.5rem, 4rem) minmax(4.5rem, 1fr) auto');
    expect(numInput).toContain('min-width: 4.5rem');
    expect(numInput).toContain('color: var(--color-text)');
    expect(numInput).toContain('opacity: 1');
    expect(numInput).not.toMatch(/overflow:\s*(hidden|clip)/);
    expect(numInput).not.toMatch(/width:\s*0/);
  });

  it('contains shared workspace overlays without a command row', () => {
    expect(CSS).toMatch(/\.workspace\s*\{[^}]*position:\s*relative/);
    expect(CSS).toMatch(/\.workspace-overlay-host\s*\{[^}]*position:\s*absolute/);
    expect(CSS).toMatch(/\.assistant-overlay\s*\{[^}]*position:\s*absolute/);
    expect(CSS).toMatch(/\.help-overlay\s*\{[^}]*position:\s*absolute/);
    expect(CSS).not.toContain('--shell-commandbar-h');
  });
});
