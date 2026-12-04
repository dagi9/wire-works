import { describe, expect, it } from 'vitest';
import { parseCommandLine, withProject } from '../src/app/commandLine';

describe('command line parser', () => {
  it('parses project name', () => {
    const parsed = parseCommandLine('name Earring proof', '2026-12-03T00:00:00.000Z');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.command.type).toBe('project.setName');
  });

  it('parses single tolerance updates', () => {
    const parsed = parseCommandLine('tol fabrication 0.3', '2026-12-03T00:00:00.000Z');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.command).toMatchObject({ type: 'project.setTolerance', key: 'fabricationMm', value: 0.3 });
    }
  });

  it('parses parameter assignment', () => {
    const parsed = parseCommandLine('param wireDiameter = 0.8', '2026-12-03T00:00:00.000Z');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.command).toMatchObject({ type: 'parameter.add', name: 'wireDiameter', expression: '0.8' });
  });

  it('attaches project id and timestamp', () => {
    const parsed = withProject(parseCommandLine('name Test', '2026-12-03T00:00:00.000Z'), 'prj_1');
    expect(parsed.ok && parsed.command.projectId).toBe('prj_1');
    expect(parsed.ok && parsed.command.at).toBe('2026-12-03T00:00:00.000Z');
  });

  it('rejects unknown commands', () => {
    expect(parseCommandLine('explode').ok).toBe(false);
  });
});
