import { applyCommand, normalizeCommand, type Command, type CommandEnvelope } from './commands';
import { createProject, validateProject, type Project } from '../domain/project';

export interface DocumentState {
  project: Project;
  commands: CommandEnvelope[];
}

export interface SerializedDocument {
  project: Project;
  commands: CommandEnvelope[];
}

export function createDocument(name?: string): DocumentState {
  return { project: createProject(name), commands: [] };
}

/** A clean replay base that keeps identity/timestamps but no derived state. */
export function baseFromProject(project: Project): Project {
  const base = createProject(project.name, project.createdAt);
  return { ...base, id: project.id, units: project.units, tolerances: { ...project.tolerances } };
}

export function dispatch(state: DocumentState, command: Command): DocumentState {
  const seq = state.commands.length + 1;
  const normalized = normalizeCommand(state.project, seq, command);
  const envelope: CommandEnvelope = { seq, command: normalized };
  return { project: applyCommand(state.project, normalized), commands: [...state.commands, envelope] };
}

export function serializeDocument(state: DocumentState): string {
  const serialized: SerializedDocument = { project: state.project, commands: state.commands };
  return JSON.stringify(serialized, null, 2);
}

/**
 * Key-order independent JSON, used for the replay equality check.
 * A document saved before a field existed (for example the E23 `relations`
 * record) still compares equal to its replay, because the missing field is
 * filled in with its empty value before the comparison.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
}

export function parseDocument(json: string): DocumentState {
  const parsed = JSON.parse(json) as SerializedDocument;
  validateProject(parsed.project);
  if (!Array.isArray(parsed.commands)) throw new Error('Document commands must be an array');

  // Rebuild from a clean base with the persisted identity, then replay the log.
  // The saved project is the expected end state; it must not be mutated again.
  let project = baseFromProject(parsed.project);
  const replayed: CommandEnvelope[] = [];
  parsed.commands.forEach((envelope, index) => {
    if (envelope.seq !== index + 1) throw new Error(`Invalid command sequence at ${index}`);
    project = applyCommand(project, envelope.command);
    replayed.push(envelope);
  });

  const expected = {
    ...parsed.project,
    relations: parsed.project.relations ?? {},
    library: parsed.project.library ?? {}
  };
  if (stableStringify(project) !== stableStringify(expected)) {
    throw new Error('Command replay does not reproduce the saved project state');
  }
  return { project, commands: replayed };
}

export function replayCommands(commands: Command[], name?: string): Project {
  let state = createDocument(name);
  for (const command of commands) state = dispatch(state, command);
  return state.project;
}

export function rebuildDocument(base: Project, commands: CommandEnvelope[]): DocumentState {
  let project = baseFromProject(base);
  commands.forEach((envelope, index) => {
    if (envelope.seq !== index + 1) throw new Error(`Invalid command sequence at ${index}`);
    project = applyCommand(project, envelope.command);
  });
  return { project, commands };
}
