import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, rm, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { validateProjectBackup } from '../src/projectBackup.ts';
import type { ProjectBackup } from '../src/projectBackup.ts';
import { projectArchiveLimit } from '../src/projectArchive.ts';
import type { WorkbenchBatches } from './workbenchBatches.ts';

const maxDatabaseBytes = 8 * 1024 ** 3;
const maxUploadBytes = maxDatabaseBytes + projectArchiveLimit;
const lifetime = 60 * 60_000;
type Manifest = { format: 'signal-lab-project-bundle'; version: 1; projectBytes: number; databaseBytes: number; projectHash: string; databaseHash: string };
type RestoreReceipt={importedIds:string[];existingIds:string[]};
type StagedArchive = { folder: string; at: number; project: ProjectBackup; database: string; file?: string; batches: number; runs: number; busy: boolean; restored?:RestoreReceipt };

async function fileHash(filename: string) {
 const hash = createHash('sha256');
 for await (const chunk of createReadStream(filename)) hash.update(chunk);
 return hash.digest('hex');
}

function validateDatabase(filename:string):Promise<{batches:number;runs:number}>{
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./batchArchiveValidationWorker.ts',import.meta.url),{workerData:{filename}});
  worker.once('message',message=>message.error?reject(Error(message.error)):resolve(message.summary));
  worker.once('error',reject);
  worker.once('exit',code=>{if(code!==0)reject(Error('批次归档校验进程意外结束'));});
 });
}

// The envelope has two length-delimited payloads. Database vectors never enter a browser JSON string.
async function unpack(filename: string, destination: string) {
 const input = createReadStream(filename);
 const reader = input.pipe(createGunzip());
 input.on('error',error=>reader.destroy(error));
 const iterator = reader[Symbol.asyncIterator]();
 let pending: Buffer = Buffer.alloc(0);
 const fill = async () => {
  if (pending.length) return;
  const next = await iterator.next();
  if (next.done) throw Error('归档文件被截断');
  pending = Buffer.from(next.value);
 };
 async function* take(bytes: number) {
  while (bytes > 0) {
   await fill();
   const size = Math.min(bytes, pending.length);
   yield pending.subarray(0, size);
   pending = pending.subarray(size);
   bytes -= size;
  }
 }
 try {
  const header: number[] = [];
  while (true) {
   await fill();
   const byte = pending[0]; pending = pending.subarray(1);
   if (byte === 10) break;
   header.push(byte);
   if (header.length > 4096) throw Error('归档文件头过长');
  }
  const m = JSON.parse(Buffer.from(header).toString('utf8')) as Manifest;
  if (m.format !== 'signal-lab-project-bundle' || m.version !== 1 ||
      !Number.isSafeInteger(m.projectBytes) || m.projectBytes < 2 || m.projectBytes > projectArchiveLimit ||
      !Number.isSafeInteger(m.databaseBytes) || m.databaseBytes < 1 || m.databaseBytes > maxDatabaseBytes ||
      !/^[a-f0-9]{64}$/.test(m.projectHash) || !/^[a-f0-9]{64}$/.test(m.databaseHash)) throw Error('完整项目归档格式无效');
  const chunks: Buffer[] = [];
  for await (const chunk of take(m.projectBytes)) chunks.push(chunk);
  const projectData = Buffer.concat(chunks);
  if (createHash('sha256').update(projectData).digest('hex') !== m.projectHash) throw Error('课程数据校验不通过');
  const project = validateProjectBackup(JSON.parse(projectData.toString('utf8')));
  const hash = createHash('sha256');
  const handle = await open(destination, 'wx');
  try {
   for await (const chunk of take(m.databaseBytes)) {
    hash.update(chunk);
    let offset = 0;
    while (offset < chunk.length) offset += (await handle.write(chunk, offset)).bytesWritten;
   }
  } finally { await handle.close(); }
  if (hash.digest('hex') !== m.databaseHash) throw Error('批次数据库校验不通过');
  if (pending.length || !(await iterator.next()).done) throw Error('归档包含未声明的数据');
  return project;
 } finally { input.destroy();reader.destroy(); }
}

export class ProjectArchives {
 private readonly staged = new Map<string, StagedArchive>();
 private readonly root: string;
 private readonly batches: WorkbenchBatches;
 private initialized?:Promise<void>;
 private readonly timer:ReturnType<typeof setInterval>;
 constructor(root: string, batches: WorkbenchBatches) {
  this.root=root;this.batches=batches;
  this.timer=setInterval(()=>{void this.prune().catch(()=>{});},10*60_000);this.timer.unref();
 }
 close(){clearInterval(this.timer);}

 private initialize(){
  this.initialized??=(async()=>{
   await mkdir(this.root,{recursive:true});
   for(const entry of await readdir(this.root,{withFileTypes:true})){
    if(!entry.isDirectory()||!entry.name.startsWith('archive-'))continue;
    const folder=path.join(this.root,entry.name);
    if(Date.now()-(await stat(folder)).mtimeMs>lifetime)await rm(folder,{recursive:true,force:true});
   }
  })();
  return this.initialized;
 }

 private async prune() {
  for (const [token, entry] of this.staged) if (!entry.busy && Date.now() - entry.at > lifetime) {
   this.staged.delete(token);
   await rm(entry.folder, { recursive: true, force: true });
  }
 }

 private async folder() {
  await this.initialize();
  await this.prune();
  await mkdir(this.root, { recursive: true });
  return mkdtemp(path.join(this.root, 'archive-'));
 }

 async create(raw: unknown) {
  const project = validateProjectBackup(raw);
  const bytes = Buffer.from(JSON.stringify(project));
  if (bytes.length > projectArchiveLimit) throw Error('课程与浏览器历史超过 64 MiB，请先分别导出大型历史');
  const folder = await this.folder(), database = path.join(folder, 'batches.sqlite');
  try {
   await this.batches.snapshotDatabase(database);
   const info = await stat(database);
   if (info.size > maxDatabaseBytes) throw Error('批次数据库超过 8 GiB，请分项目归档');
   const counts = await validateDatabase(database);
   const manifest: Manifest = { format: 'signal-lab-project-bundle', version: 1, projectBytes: bytes.length, databaseBytes: info.size,
    projectHash: createHash('sha256').update(bytes).digest('hex'), databaseHash: await fileHash(database) };
   const file = path.join(folder, 'project.siglab');
   await pipeline(Readable.from((async function* () {
    yield Buffer.from(JSON.stringify(manifest) + '\n'); yield bytes;
    for await (const chunk of createReadStream(database)) yield chunk;
   })()), createGzip(), createWriteStream(file));
   const token = randomUUID();
   this.staged.set(token, { folder, at: Date.now(), project, database, file, ...counts, busy: false });
   return { token, ...counts, bytes: (await stat(file)).size };
  } catch (error) { await rm(folder, { recursive: true, force: true }); throw error; }
 }

 async preview(upload: IncomingMessage) {
  const folder = await this.folder(), file = path.join(folder, 'upload.siglab'), database = path.join(folder, 'batches.sqlite');
  try {
   let bytes = 0;
   await pipeline(upload, new Transform({ transform(chunk, _encoding, callback) {
    bytes += chunk.length;
    callback(bytes > maxUploadBytes ? Error('归档超过 8 GiB 上传限制') : null, chunk);
   } }), createWriteStream(file));
   const project = await unpack(file, database);
   const counts = await validateDatabase(database);
   const token = randomUUID();
   this.staged.set(token, { folder, at: Date.now(), project, database, ...counts, busy: false });
   await rm(file);
   return { token, project, ...counts };
  } catch (error) { await rm(folder, { recursive: true, force: true }); throw error; }
 }

 restore(token: unknown) {
  if (typeof token !== 'string') throw Error('归档确认标识无效');
  const entry = this.staged.get(token);
  if (!entry || entry.file || Date.now() - entry.at > lifetime) throw Error('归档预检已过期，请重新选择文件');
  // Import is idempotent, so a lost response can safely be retried with this token.
  entry.restored??=this.batches.importValidatedDatabaseArchive(entry.database);
  return entry.restored;
 }

 status(token:unknown){
  if(typeof token!=='string')throw Error('归档确认标识无效');
  const entry=this.staged.get(token);
  if(!entry||entry.file||Date.now()-entry.at>lifetime)throw Error('归档预检已过期，请重新选择文件');
  return entry.restored?{state:'restored' as const,result:entry.restored}:{state:'ready' as const};
 }

 async download(token: string, res: ServerResponse) {
  const entry = this.staged.get(token);
  if (!entry?.file || Date.now() - entry.at > lifetime) throw Error('下载已过期，请重新导出');
  entry.busy = true;
  try {
   res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="signal-lab-project.siglab"',
    'Content-Length': (await stat(entry.file)).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
   await pipeline(createReadStream(entry.file), res);
  } finally { entry.busy = false; }
 }
}
