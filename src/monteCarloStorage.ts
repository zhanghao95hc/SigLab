import { resultDatabase } from './resultArchive.ts';
import { validateMonteReport, validateMonteReports } from './monteCarlo.ts';
import type { MonteReport } from './monteCarlo.ts';
let fallback:MonteReport[]=[],pending=Promise.resolve(),failure:unknown=null;
function memory(){if(typeof indexedDB!=='undefined')return false;if(typeof window!=='undefined')throw Error('浏览器未提供 IndexedDB，批次仅在当前会话可用');return true;}
export async function readMonteReports(){if(memory())return structuredClone(fallback);const db=await resultDatabase();try{return await new Promise<MonteReport[]>((resolve,reject)=>{const r=db.transaction('monte-carlo').objectStore('monte-carlo').getAll();r.onsuccess=()=>{try{resolve(validateMonteReports(r.result).sort((a,b)=>b.at.localeCompare(a.at)));}catch(e){reject(e);}};r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function write(report:MonteReport){const value=validateMonteReport(report);if(memory()){fallback=[value,...fallback.filter(r=>r.id!==value.id)].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,3);return;}
 const db=await resultDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('monte-carlo','readwrite'),store=tx.objectStore('monte-carlo');store.put(value);let count=0;const r=store.index('created').openKeyCursor(null,'prev');r.onsuccess=()=>{const cursor=r.result;if(!cursor)return;if(++count>3)store.delete(cursor.primaryKey);cursor.continue();};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('蒙特卡洛批次保存失败'));tx.onerror=()=>reject(tx.error??Error('蒙特卡洛存储失败'));});}finally{db.close();}
}
export function saveMonteReport(report:MonteReport){const next=pending.then(()=>write(report));pending=next.then(()=>{failure=null;},e=>{failure=e;});return next;}
export async function flushMonteReports(strict=false){await pending;if(strict&&failure)throw Error('蒙特卡洛批次尚未完整保存，请重试保存后导出整个项目');}
export function setMonteFallback(reports:MonteReport[]){fallback=validateMonteReports(reports);failure=null;}
