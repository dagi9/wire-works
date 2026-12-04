export interface JobContext {
  signal: AbortSignal;
  reportProgress(percent: number, message?: string): void;
}

export interface Job {
  id: string;
  name: string;
  status: 'running' | 'done' | 'cancelled' | 'failed';
  progress: number;
  message?: string;
  error?: string;
}

type JobListener = (job: Job) => void;

export class JobManager {
  private jobs = new Map<string, Job>();
  private controllers = new Map<string, AbortController>();
  private listeners = new Set<JobListener>();

  subscribe(listener: JobListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(): Job[] {
    return [...this.jobs.values()];
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  async run<T>(name: string, work: (ctx: JobContext) => Promise<T>): Promise<T> {
    const id = `${name}_${crypto.randomUUID()}`;
    const controller = new AbortController();
    const job: Job = { id, name, status: 'running', progress: 0 };
    this.jobs.set(id, job);
    this.controllers.set(id, controller);
    this.emit(job);

    try {
      const result = await work({
        signal: controller.signal,
        reportProgress: (percent, message) => {
          const current = this.jobs.get(id);
          if (!current) return;
          current.progress = Math.max(0, Math.min(100, percent));
          current.message = message;
          this.emit(current);
        }
      });
      if (controller.signal.aborted) throw new DOMException('Job cancelled', 'AbortError');
      const done = this.jobs.get(id)!;
      done.status = 'done';
      done.progress = 100;
      this.emit(done);
      return result;
    } catch (error) {
      const current = this.jobs.get(id)!;
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        current.status = 'cancelled';
        current.error = 'cancelled';
      } else {
        current.status = 'failed';
        current.error = error instanceof Error ? error.message : String(error);
      }
      this.emit(current);
      throw error;
    } finally {
      this.controllers.delete(id);
    }
  }

  cancel(id: string): void {
    this.controllers.get(id)?.abort();
  }

  private emit(job: Job): void {
    for (const listener of this.listeners) listener(job);
  }
}

export const jobManager = new JobManager();
