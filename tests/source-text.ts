import { readFileSync } from 'node:fs';

export function normalizeSourceText(content: string): string {
  return content.replace(/\r\n/g, '\n');
}

export function readSourceText(path: string): string {
  return normalizeSourceText(readFileSync(path, 'utf8'));
}
