import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HelpPanel } from '../src/app/HelpPanel';
import { ASSISTANT_ROLE } from '../src/ai/prompt';
import { COMMAND_REFERENCE } from '../src/ai/tools';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readBytes = (path: string) => readFileSync(resolve(ROOT, path));
const readText = (path: string) => readBytes(path).toString('utf8');
const sha256 = (path: string) => createHash('sha256').update(readBytes(path)).digest('hex').toUpperCase();

afterEach(() => cleanup());

describe('koko brand assets', () => {
  it('keeps both supplied logos byte-for-byte intact', () => {
    expect(sha256('public/brand/koko-main-logo.png')).toBe('DC546901B5DA72A6679B13A6A9312ED57F469418CD82DA2E83CEE964473789C2');
    expect(sha256('public/brand/koko-mark.png')).toBe('4322B5027FDC6C96AFD0328B41DE028B66B68590F388EB73EB48A8A308E275B7');
  });

  it('builds a valid multi-size PNG-backed ICO', () => {
    const ico = readBytes('build/icon.ico');
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(7);

    const sizes: number[] = [];
    for (let index = 0; index < ico.readUInt16LE(4); index += 1) {
      const entry = 6 + index * 16;
      const width = ico[entry] || 256;
      const height = ico[entry + 1] || 256;
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      sizes.push(width);
      expect(height).toBe(width);
      expect(ico.readUInt16LE(entry + 4)).toBe(1);
      expect(ico.readUInt16LE(entry + 6)).toBe(32);
      expect(offset + length).toBeLessThanOrEqual(ico.length);
      expect(ico.subarray(offset, offset + 8).toString('hex')).toBe('89504e470d0a1a0a');
    }
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);

    const png = readBytes('build/icon.png');
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);
  });
});

describe('koko product naming', () => {
  it('names the document, package and installer consistently without changing compatibility identifiers', () => {
    expect(readText('index.html')).toContain('<title>koko wire works</title>');
    expect(readText('README.md')).toMatch(/^# koko wire works — Production Build/m);

    const builder = readText('electron-builder.yml');
    expect(builder).toMatch(/^appId: com\.dagi9\.wireworks$/m);
    expect(builder).toMatch(/^productName: koko wire works$/m);
    expect(builder).toContain('shortcutName: koko wire works');
    expect(builder).toContain('artifactName: koko-wire-works-Setup-${version}-${arch}.${ext}');
    expect(builder).toMatch(/^  repo: wire-works$/m);

    const packageJson = JSON.parse(readText('package.json')) as { name: string; description: string };
    expect(packageJson.name).toBe('wire-works-cad');
    expect(packageJson.description).toContain('koko wire works');
  });

  it('uses the current name in the guide and assistant surfaces', () => {
    render(createElement(HelpPanel, { onClose: () => undefined, onLoadExample: () => undefined }));
    expect(screen.getByRole('dialog', { name: 'koko wire works guide' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Learn koko wire works in five minutes' })).toBeTruthy();
    expect(ASSISTANT_ROLE).toContain('bench assistant of koko wire works');
    expect(COMMAND_REFERENCE).toContain('command line of koko wire works');
  });
});
