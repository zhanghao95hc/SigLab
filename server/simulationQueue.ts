export type JobState = 'waiting' | 'running' | 'completed' | 'failed' | 'cancelled';
type Work<T> = (control: { signal: AbortSignal; progress: (done: number) => void }) => Promise<T>;

export class QueueFull extends Error {
  constructor() { super('本地仿真等待队列已满，请在现有任务结束后重试。'); }
}

class Job<T> {
  state: JobState = 'waiting';
  done = 0;
  finishedAt = 0;
  result?: T;
  error?: unknown;
  readonly controller = new AbortController();
  readonly completion: Promise<T>;
  private resolve!: (result: T) => void;
  private reject!: (error: unknown) => void;
  private readonly work: Work<T>;
  readonly total: number;

  constructor(work: Work<T>, total: number) {
    this.work = work;
    this.total = total;
    this.completion = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
  }

  async start() {
    this.state = 'running';
    try {
      this.result = await this.work({ signal: this.controller.signal, progress: done => { this.done = done; } });
      this.state = this.controller.signal.aborted ? 'cancelled' : 'completed';
      this.resolve(this.result);
    } catch (error) {
      this.error = error;
      this.state = this.controller.signal.aborted ? 'cancelled' : 'failed';
      this.reject(error);
    } finally { this.finishedAt = Date.now(); }
  }

  cancelBeforeStart() {
    this.controller.abort();
    this.state = 'cancelled';
    this.finishedAt = Date.now();
    this.reject(Error('已取消等待中的仿真'));
  }
}

export type SimulationJob<T> = Job<T>;
export class SimulationQueue {
  private running = 0;
  private waiting: Array<{ job: Job<unknown> }> = [];
  private readonly parallel: number;
  private readonly capacity: number;

  constructor(parallel = 2, capacity = 16) {
    this.parallel = parallel;
    this.capacity = capacity;
  }

  summary() { return { running: this.running, waiting: this.waiting.length, slots: this.parallel }; }

  submit<T>(work: Work<T>, total = 1): SimulationJob<T> {
    if (this.waiting.length >= this.capacity) throw new QueueFull();
    const job = new Job(work, total);
    this.waiting.push({ job: job as Job<unknown> });
    this.drain();
    return job;
  }

  position<T>(job: SimulationJob<T>) {
    return this.waiting.findIndex(item => item.job === job) + 1;
  }

  cancel<T>(job: SimulationJob<T>, onlyWaiting = false) {
    const index = this.position(job) - 1;
    if (index >= 0) {
      this.waiting.splice(index, 1);
      job.cancelBeforeStart();
      this.drain();
    } else if (!onlyWaiting && job.state === 'running') job.controller.abort();
  }

  private drain() {
    while (this.running < this.parallel && this.waiting.length) {
      const { job } = this.waiting.shift()!;
      this.running++;
      void job.start().finally(() => { this.running--; this.drain(); });
    }
  }
}
