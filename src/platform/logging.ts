export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  seq: number;
  at: string;
  level: LogLevel;
  message: string;
  data?: unknown;
}

export class Logger {
  private entries: LogEntry[] = [];
  private seq = 1;
  private listeners = new Set<(entry: LogEntry) => void>();

  constructor(private maxEntries = 500) {}

  debug(message: string, data?: unknown): void {
    this.push('debug', message, data);
  }

  info(message: string, data?: unknown): void {
    this.push('info', message, data);
  }

  warn(message: string, data?: unknown): void {
    this.push('warn', message, data);
  }

  error(message: string, data?: unknown): void {
    this.push('error', message, data);
  }

  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  private push(level: LogLevel, message: string, data?: unknown): void {
    const entry: LogEntry = { seq: this.seq++, at: new Date().toISOString(), level, message, data };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) this.entries.splice(0, this.entries.length - this.maxEntries);
    for (const listener of this.listeners) listener(entry);
    const line = `[${entry.level}] ${entry.message}`;
    if (level === 'error') console.error(line, data ?? '');
    else if (level === 'warn') console.warn(line, data ?? '');
    else console.log(line, data ?? '');
  }
}

export const logger = new Logger();
