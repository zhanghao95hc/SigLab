import { validateSimulationProvenance, type SimulationProvenance } from './simulationProvenance.ts';
import { validateVariationSnapshot } from './sramVariation.ts';
import { validateCourseValidationReport } from './courseValidation.ts';

export const maxPinnedSimulationArchives=10;
export type SimulationArchive = { pinned?:boolean; provenance?:SimulationProvenance; id:string; endpoint:string; at:string; payload:unknown; result:Record<string,unknown> };
const endpoints=['/api/course-validation','/api/course-reference','/api/schematic','/api/schematic-noise','/api/folded-performance','/api/spice','/api/sampling-continuous','/api/cmfb','/api/sram','/api/sram-variation','/api/sram-peripheral','/api/digital','/api/folded','/api/bias-generator','/api/sram-column','/api/bias-system'];
const fallback:SimulationArchive[]=[];
export type ArchiveSummary = Pick<SimulationArchive,'id'|'at'|'endpoint'|'pinned'> & {lesson?:string};
export const archiveStores = ['runs','run-directory'];

export function archiveSummary(row:SimulationArchive):ArchiveSummary {
 const {id,at,endpoint,pinned}=row;
 const lesson=endpoint==='/api/course-validation' ? (row.result?.request as {lesson?:unknown})?.lesson
  : endpoint==='/api/spice' ? (row.payload as {id?:unknown})?.id : undefined;
 return {id,at,endpoint,...(pinned!==undefined?{pinned}:{}),...(typeof lesson==='string'?{lesson}:{})};
}
function newestFirst(a:ArchiveSummary,b:ArchiveSummary){return Date.parse(b.at)-Date.parse(a.at)||b.id.localeCompare(a.id);}
export function retainSimulationArchives<T extends ArchiveSummary>(rows:T[]){
 const ordered=[...rows].sort(newestFirst);
 const pinned=ordered.filter(row=>row.pinned);
 if(pinned.length>maxPinnedSimulationArchives)throw Error('最多固定 '+maxPinnedSimulationArchives+' 项基准，请先取消其他固定或导出备份');
 const temporary=ordered.filter(row=>!row.pinned),latestBatch=temporary.find(row=>row.endpoint==='/api/sram-variation');
 return [...pinned,...(latestBatch?[latestBatch]:[]),...temporary.filter(row=>row!==latestBatch)].slice(0,pinned.length+20);
}
export function validateArchive(raw:unknown):SimulationArchive[]{
  if(!Array.isArray(raw)||raw.length>40)throw Error('仿真存档最多 40 条');
  if(raw.filter(row=>row?.pinned===true).length>maxPinnedSimulationArchives)throw Error('固定基准数量超过上限');
  const ids=new Set<string>();
  return raw.map(r=>{
    if(!r||typeof r!=='object'||typeof r.id!=='string'||!r.id||r.id.length>100||ids.has(r.id)||!endpoints.includes(r.endpoint)||typeof r.at!=='string'||!Number.isFinite(Date.parse(r.at))||!r.result||typeof r.result!=='object')throw Error('仿真存档格式无效');
    if(r.pinned!==undefined&&typeof r.pinned!=='boolean')throw Error('固定存档标志无效');
    if(r.endpoint==='/api/sram-variation')validateVariationSnapshot(r.result);
    else if(r.endpoint==='/api/course-validation')validateCourseValidationReport(r.result);
    else if(typeof r.result.log!=='string'||r.result.log.length>1048576||typeof r.result.netlist!=='string')throw Error('仿真存档格式无效');
    ids.add(r.id);
    if(r.result.provenance!==undefined)validateSimulationProvenance(r.result.provenance);
    const provenance=r.provenance===undefined?r.result.provenance:r.provenance;
    return{...(r.pinned===undefined?{}:{pinned:r.pinned}),...(provenance===undefined?{}:{provenance:validateSimulationProvenance(provenance)}),id:r.id,endpoint:r.endpoint,at:r.at,payload:r.payload,result:r.result};
  });
}
export class ArchiveUpgradeBlocked extends Error {
 constructor(){super('请关闭其他课程标签页后重试历史数据库升级');}
}
let upgradeBlocked=false;
function finishBlockedUpgrade(){
 upgradeBlocked=false;
 if(typeof window!=='undefined')window.dispatchEvent(new Event('signal-lab:archive-updated'));
}
export function resultDatabase(){
 return new Promise<IDBDatabase>((resolve,reject)=>{
  // An open request queued behind a blocked upgrade would otherwise hang
  // without receiving its own blocked event.
  if(upgradeBlocked){reject(new ArchiveUpgradeBlocked());return;}
  let blocked=false;
  const r=indexedDB.open('signal-lab-results',4);
  r.onupgradeneeded=()=>{
   const db=r.result;
   if(!db.objectStoreNames.contains('runs'))db.createObjectStore('runs',{keyPath:'id'});
   if(!db.objectStoreNames.contains('workbench'))db.createObjectStore('workbench');
   if(!db.objectStoreNames.contains('monte-carlo'))db.createObjectStore('monte-carlo',{keyPath:'id'}).createIndex('created','at');
   if(!db.objectStoreNames.contains('run-directory')){
    // Migrate one payload at a time. The schema and directory commit atomically.
    const directory=db.createObjectStore('run-directory',{keyPath:'id'});
    const cursor=r.transaction!.objectStore('runs').openCursor();
    cursor.onsuccess=()=>{
     const row=cursor.result;
     if(row){directory.put(archiveSummary(row.value));row.continue();}
    };
   }
  };
  r.onsuccess=()=>{
   if(blocked){r.result.close();finishBlockedUpgrade();return;}
   r.result.onversionchange=()=>r.result.close();
   resolve(r.result);
  };
  r.onerror=()=>{if(blocked)finishBlockedUpgrade();reject(r.error);};
  r.onblocked=()=>{upgradeBlocked=blocked=true;reject(new ArchiveUpgradeBlocked());};
 });
}

async function archiveTransaction<T>(mode:IDBTransactionMode,run:(tx:IDBTransaction,done:(value:T)=>void)=>void){
 const db=await resultDatabase();
 try{
  return await new Promise<T>((resolve,reject)=>{
   const tx=db.transaction(archiveStores,mode);
   let value:T;
   tx.oncomplete=()=>resolve(value);
   tx.onabort=()=>reject(tx.error??Error('仿真档案操作未完成'));
   try{run(tx,result=>{value=result;});}
   catch(error){tx.abort();reject(error);}
  });
 }finally{db.close();}
}

export async function readArchiveDirectory():Promise<ArchiveSummary[]>{
 if(typeof indexedDB==='undefined'){
  if(typeof window!=='undefined')throw Error('浏览器未提供历史数据库');
  return fallback.map(archiveSummary).sort(newestFirst);
 }
 return archiveTransaction('readonly',(tx,done)=>{
  const request=tx.objectStore('run-directory').getAll();
  request.onsuccess=()=>done(request.result.sort(newestFirst));
 });
}

export async function readArchiveEntry(id:string):Promise<SimulationArchive|undefined>{
 if(typeof indexedDB==='undefined')return fallback.find(row=>row.id===id);
 return archiveTransaction('readonly',(tx,done)=>{
  const request=tx.objectStore('runs').get(id);
  request.onsuccess=()=>done(request.result);
 });
}

// Filter before deserializing waveforms. Read both stores under the same snapshot.
export async function readResultArchive(select?:(row:ArchiveSummary)=>boolean,limit=Infinity):Promise<SimulationArchive[]>{
 if(typeof indexedDB==='undefined'){
  return [...fallback].sort(newestFirst).filter(row=>!select||select(archiveSummary(row))).slice(0,limit);
 }
 return archiveTransaction('readonly',(tx,done)=>{
  const store=tx.objectStore('runs');
  if(!select){
   const all=store.getAll();
   all.onsuccess=()=>done(all.result.sort(newestFirst).slice(0,limit));
   return;
  }
  const request=tx.objectStore('run-directory').getAll();
  request.onsuccess=()=>{
   const selected=(request.result as ArchiveSummary[]).filter(select).sort(newestFirst).slice(0,limit);
   const rows:SimulationArchive[]=[];
   for(const {id} of selected){
    const entry=store.get(id);
    entry.onsuccess=()=>{if(entry.result)rows.push(entry.result);};
   }
   // Request callbacks run in order, before oncomplete publishes the array.
   done(rows);
  };
 });
}

export function writeArchiveSnapshot(tx:IDBTransaction,rows:SimulationArchive[]){
 const runs=tx.objectStore('runs'),directory=tx.objectStore('run-directory');
 runs.clear();directory.clear();
 for(const row of rows){runs.put(row);directory.put(archiveSummary(row));}
}
export async function replaceResultArchive(rows:SimulationArchive[]){
 validateArchive(rows);
 if(typeof indexedDB==='undefined'){fallback.splice(0,fallback.length,...rows);return;}
 await archiveTransaction<void>('readwrite',tx=>writeArchiveSnapshot(tx,rows));
}

type ArchiveEdit={entry:SimulationArchive}|{id:string;pinned:boolean;expected?:ArchiveSummary};
function updatedEntry(edit:ArchiveEdit,prior?:SimulationArchive){
 if('entry' in edit)return {...edit.entry,pinned:edit.entry.pinned??prior?.pinned};
 if(!prior)throw Error('原始波形已移出临时档案，请重新运行后固定基准');
 if(edit.expected&&(edit.expected.id!==prior.id||edit.expected.at!==prior.at||edit.expected.endpoint!==prior.endpoint)){
  throw Error('此档案已由另一页替换，请在最新列表中重新选择');
 }
 return {...prior,pinned:edit.pinned};
}
async function editArchive(edit:ArchiveEdit){
 const id='entry' in edit?edit.entry.id:edit.id;
 if(typeof indexedDB==='undefined'){
  if(typeof window!=='undefined')throw Error('浏览器未提供仿真存档');
  const next=updatedEntry(edit,fallback.find(row=>row.id===id));
  const rows=retainSimulationArchives([next,...fallback.filter(row=>row.id!==id)]);
  fallback.splice(0,fallback.length,...rows);
  return;
 }
 // Pinning must never reinsert a stale copy evicted or replaced by another tab.
 const db=await resultDatabase();
 try{
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction(archiveStores,'readwrite');
   const store=tx.objectStore('runs'),directory=tx.objectStore('run-directory');
   const list=directory.getAll();
   const previous='entry' in edit?undefined:store.get(id);
   const apply=()=>{
    try{
     const rows=list.result as ArchiveSummary[];
     const next=updatedEntry(edit,previous?.result);
     if(next.pinned===undefined)next.pinned=rows.find(row=>row.id===id)?.pinned;
     const summary=archiveSummary(next);
     const all=[summary,...rows.filter(row=>row.id!==id)];
     const keep=new Set(retainSimulationArchives(all).map(row=>row.id));
     if(keep.has(id)){store.put(next);directory.put(summary);}
     for(const row of all)if(!keep.has(row.id)){store.delete(row.id);directory.delete(row.id);}
    }catch(error){tx.abort();reject(error);}
   };
   (previous??list).onsuccess=apply;
   tx.oncomplete=()=>resolve();
   tx.onabort=()=>reject(tx.error??Error('仿真存档写入失败'));
  });
 }finally{db.close();}
}
export async function putSimulationArchive(entry:SimulationArchive){
 validateArchive([entry]);
 await editArchive({entry});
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
  void saveSimulationArchive({...(result.provenance===undefined?{}:{provenance:validateSimulationProvenance(result.provenance)}),id:crypto.randomUUID(),endpoint,at:new Date().toISOString(),payload,result}).then(()=>window.dispatchEvent(new Event('signal-lab:archive-updated'))).catch(()=>{});
}
export async function flushArchive(requireSuccess=false){
  await queue;
  if(requireSuccess && failed.size) {
    await Promise.allSettled([...failed.values()].map(saveSimulationArchive));
    if(failed.size)throw Error('仍有仿真结果未能写入浏览器存档，请释放存储空间后重试，或先导出当前实验');
  }
}

export async function setSimulationArchivePinned(id:string,pinned:boolean,expected?:ArchiveSummary){
 await flushArchive();
 await editArchive({id,pinned,expected});
 if(typeof window!=='undefined')window.dispatchEvent(new Event('signal-lab:archive-updated'));
}
