export type JobState = 'waiting' | 'running' | 'completed' | 'failed' | 'cancelled';
type Work<T> = (control: { signal: AbortSignal; progress: (done: number) => void }) => Promise<T>;
export type QueueResourceOptions={memory:()=>{maximumBytes:number;availableBytes:number};defaultBytes?:number};
export class QueueResourceLimit extends Error {
 constructor(){super('预计仿真内存超过本机预算，请减少保存节点、分析点数或瞬态窗口。');}
}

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
  private waiting: Array<{ job: Job<unknown>;bytes:number }> = [];
  private readonly parallel: number;
  private readonly capacity: number;
  private readonly resources?:QueueResourceOptions;
  private reservedBytes=0;
  private retryTimer?:ReturnType<typeof setTimeout>;

  constructor(parallel = 2, capacity = 16, resources?:QueueResourceOptions) {
    this.parallel = parallel;
    this.capacity = capacity;
    this.resources=resources;
  }

  summary() {
   const memory=this.resources?.memory();
   return { running:this.running,waiting:this.waiting.length,slots:this.parallel,...(memory?{resources:{
    ...memory,reservedBytes:this.reservedBytes,waitingBytes:this.waiting.reduce((sum,item)=>sum+item.bytes,0),
    limited:this.waiting.length>0&&this.running<this.parallel&&this.waiting[0].bytes>Math.min(memory.maximumBytes-this.reservedBytes,memory.availableBytes),
   }}:{})};
  }

  submit<T>(work: Work<T>, total = 1, estimatedBytes?:number): SimulationJob<T> {
    if (this.waiting.length >= this.capacity) throw new QueueFull();
    const job = new Job(work, total);
    const bytes=estimatedBytes??this.resources?.defaultBytes??128*1024*1024;
    if(!Number.isFinite(bytes)||bytes<0)throw new QueueResourceLimit();
    if(this.resources&&bytes>this.resources.memory().maximumBytes)throw new QueueResourceLimit();
    this.waiting.push({ job: job as Job<unknown>,bytes });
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
    clearTimeout(this.retryTimer);
    while (this.running < this.parallel && this.waiting.length) {
      const memory=this.resources?.memory();
      if(memory&&this.waiting[0].bytes>Math.min(memory.maximumBytes-this.reservedBytes,memory.availableBytes))break;
      const { job,bytes } = this.waiting.shift()!;
      this.running++;
      this.reservedBytes+=bytes;
      void job.start().finally(() => { this.running--;this.reservedBytes-=bytes;this.drain(); });
    }
    if(this.waiting.length&&this.running<this.parallel){this.retryTimer=setTimeout(()=>this.drain(),1000);this.retryTimer.unref();}
  }
}
