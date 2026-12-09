export class QueueFullError extends Error {
  readonly statusCode = 503;
  constructor() {
    super('Fila de compilação cheia. Tente novamente em instantes.');
    this.name = 'QueueFullError';
  }
}

export class JobQueue {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private readonly concurrency: number;
  private readonly maxQueued: number;

  constructor(concurrency = 1, maxQueued = 8) {
    this.concurrency = Math.max(1, concurrency);
    this.maxQueued = Math.max(0, maxQueued);
  }

  stats(): { active: number; queued: number; concurrency: number; maxQueued: number } {
    return { active: this.active, queued: this.waiting.length, concurrency: this.concurrency, maxQueued: this.maxQueued };
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) {
      if (this.waiting.length >= this.maxQueued) {
        throw new QueueFullError();
      }
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    }

    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      const next = this.waiting.shift();
      if (next) next();
    }
  }
}
