import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createExportManifest, SOFTWARE_VERSION } from '../src/export/manifest';
import { createDocument } from '../src/document/store';

interface VersionJson {
  version?: string;
  packages?: Record<string, { version?: string }>;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (path: string) => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8')) as VersionJson;

describe('release version', () => {
  it('keeps package, lockfile, software, and export manifest versions aligned', () => {
    const packageJson = readJson('package.json');
    const packageLock = readJson('package-lock.json');
    const lockRoot = packageLock.packages?.[''];
    const version = packageJson.version;

    expect(version).toBe('2.1.0');
    expect(packageLock.version).toBe(version);
    expect(lockRoot?.version).toBe(version);
    expect(SOFTWARE_VERSION).toBe(version);

    const manifest = createExportManifest('svg', 'version-check.svg', createDocument('Version check').project);
    expect(manifest.softwareVersion).toBe(version);
  });
});
