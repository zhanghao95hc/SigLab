import type { ProjectBackup } from './projectBackup.ts';

export const projectArchiveLimit = 64 * 1024 * 1024;
export type ProjectArchivePreview = {
 token: string;
 project: ProjectBackup;
 batches: number;
 runs: number;
};

export class ProjectArchiveRequestError extends Error {
 uncertain: boolean;
 constructor(message:string,uncertain:boolean){super(message);this.uncertain=uncertain;}
}

export class ProjectArchiveRestoreUncertain extends Error {}

export async function projectArchiveRequest<T>(action: string, body: unknown, request: typeof fetch = fetch): Promise<T> {
 const binary = typeof Blob !== 'undefined' && body instanceof Blob;
 try{
 const response = await request('/api/project-archive' + action, {
  method: 'POST',
  headers: { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' },
  body: binary ? body : JSON.stringify(body),
  signal: AbortSignal.timeout(15 * 60_000),
 });
 if (!response.ok) {
  const diagnostic=await response.json().catch(()=>null);
  throw new ProjectArchiveRequestError(diagnostic?.error || '完整项目归档暂不可用（HTTP '+response.status+'）',false);
 }
 const data = await response.json();
 return data as T;
 }catch(error){
  if(error instanceof ProjectArchiveRequestError)throw error;
  throw new ProjectArchiveRequestError(error instanceof Error?error.message:'归档连接中断',true);
 }
}
