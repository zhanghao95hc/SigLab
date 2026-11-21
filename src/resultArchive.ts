import { validateVariationSnapshot } from './sramVariation.ts';
import { validateCourseValidationReport } from './courseValidation.ts';

export type SimulationArchive = { id:string; endpoint:string; at:string; payload:unknown; result:Record<string,unknown> };
const endpoints=['/api/course-validation','/api/course-reference','/api/schematic','/api/schematic-noise','/api/folded-performance','/api/spice','/api/sampling-continuous','/api/cmfb','/api/sram','/api/sram-variation','/api/sram-peripheral','/api/digital','/api/folded','/api/bias-generator','/api/sram-column','/api/bias-system'];
const fallback:SimulationArchive[]=[];
export function validateArchive(raw:unknown):SimulationArchive[]{
  if(!Array.isArray(raw)||raw.length>40)throw Error('仿真存档最多 40 条');
  const ids=new Set<string>();
  return raw.map(r=>{
    if(!r||typeof r!=='object'||typeof r.id!=='string'||r.id.length>100||ids.has(r.id)||!endpoints.includes(r.endpoint)||!Number.isFinite(Date.parse(r.at))||!r.result||typeof r.result!=='object')throw Error('仿真存档格式无效');
    if(r.endpoint==='/api/sram-variation')validateVariationSnapshot(r.result);
    else if(r.endpoint==='/api/course-validation')validateCourseValidationReport(r.result);
    else if(typeof r.result.log!=='string'||r.result.log.length>1048576||typeof r.result.netlist!=='string')throw Error('仿真存档格式无效');
    ids.add(r.id);
    return{id:r.id,endpoint:r.endpoint,at:r.at,payload:r.payload,result:r.result};
  });
}
export async function resultDatabase(){return await new Promise<IDBDatabase>((resolve,reject)=>{let blocked=false;const r=indexedDB.open('signal-lab-results',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('runs'))r.result.createObjectStore('runs',{keyPath:'id'});if(!r.result.objectStoreNames.contains('workbench'))r.result.createObjectStore('workbench');if(!r.result.objectStoreNames.contains('monte-carlo'))r.result.createObjectStore('monte-carlo',{keyPath:'id'}).createIndex('created','at');};r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(Error('请关闭其他课程标签页后重试历史数据库升级'));};});}
export async function readResultArchive():Promise<SimulationArchive[]>{
  if(typeof indexedDB==='undefined')return [...fallback];
  const db=await resultDatabase();try{return await new Promise((resolve,reject)=>{const r=db.transaction('runs').objectStore('runs').getAll();r.onsuccess=()=>resolve((r.result as SimulationArchive[]).sort((a,b)=>b.at.localeCompare(a.at)));r.onerror=()=>reject(r.error);});}finally{db.close();}
}
export async function replaceResultArchive(rows:SimulationArchive[]){
  validateArchive(rows);if(typeof indexedDB==='undefined'){fallback.splice(0,fallback.length,...rows);return;}
  const db=await resultDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('runs','readwrite'),store=tx.objectStore('runs');store.clear();for(const row of rows)store.put(row);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('仿真存档写入失败'));tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
export async function putSimulationArchive(entry: SimulationArchive) {
  validateArchive([entry]);
  const retain = (rows: SimulationArchive[]) => {
    const ordered = rows.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
    const latestBatch = ordered.find(row => row.endpoint === '/api/sram-variation');
    return [ ...(latestBatch ? [latestBatch] : []), ...ordered.filter(row => row !== latestBatch) ].slice(0, 20);
  };
  if (typeof indexedDB === 'undefined') {
    if (typeof window !== 'undefined') throw Error('浏览器未提供仿真存档');
    const rows = retain([entry, ...fallback.filter(r => r.id !== entry.id)]);
    fallback.splice(0, fallback.length, ...rows);
    return;
  }
  const db = await resultDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('runs', 'readwrite'), store = tx.objectStore('runs');
      store.put(entry);
      // The insertion and retention run under the same write lock across tabs.
      const request = store.getAll();
      request.onsuccess = () => {
        const keep = new Set(retain(request.result as SimulationArchive[]).map(row => row.id));
        for (const row of request.result as SimulationArchive[]) if (!keep.has(row.id)) store.delete(row.id);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error('仿真存档写入失败'));
      tx.onerror = () => reject(tx.error ?? Error('仿真存档写入失败'));
    });
  } finally { db.close(); }
}
let queue=Promise.resolve();
const failed = new Map<string, SimulationArchive>();
export function saveSimulationArchive(entry: SimulationArchive) {
  const next = queue.then(() => putSimulationArchive(entry));
  queue = next.then(() => { failed.delete(entry.id); }, () => {
    failed.set(entry.id, entry);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('signal-lab:archive-unavailable'));
  });
  return next;
}
export function archiveSimulation(endpoint:string,payload:unknown,result:Record<string,unknown>){
  if(typeof window==='undefined')return;
  void saveSimulationArchive({id:crypto.randomUUID(),endpoint,at:new Date().toISOString(),payload,result}).then(()=>window.dispatchEvent(new Event('signal-lab:archive-updated'))).catch(()=>{});
}
export async function flushArchive(requireSuccess=false){
  await queue;
  if(requireSuccess && failed.size) {
    await Promise.allSettled([...failed.values()].map(saveSimulationArchive));
    if(failed.size)throw Error('仍有仿真结果未能写入浏览器存档，请释放存储空间后重试，或先导出当前实验');
  }
}
