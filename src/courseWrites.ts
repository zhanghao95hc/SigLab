import { maxExperimentRecords,validateExperiments } from './storage.ts';
import type { Experiment } from './storage.ts';

// Keep the existing project/backup keys. Serialize the read, merge and write,
// including saves issued in the same tick from two tabs.
export async function courseTransaction<T>(commit:()=>T):Promise<T>{
 if(navigator.locks)return navigator.locks.request('signal-lab:course-write',commit);
 // Older WebViews can serialize the same synchronous operation using a shared
 // IndexedDB read/write transaction. Never fall back to an unlocked overwrite.
 return new Promise<T>((resolve,reject)=>{
  const request=indexedDB.open('signal-lab-course-writes',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('queue');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result;
   const tx=db.transaction('queue','readwrite');
   let value:T;
   tx.oncomplete=()=>{db.close();resolve(value);};
   tx.onabort=()=>{db.close();reject(tx.error);};
   tx.objectStore('queue').get('lock').onsuccess=()=>{
    try{value=commit();}catch(error){tx.abort();reject(error);}
   };
  };
 });
}
export type RecordEdit={add:Experiment[]}|{remove:string;expected?:Experiment};
export class RecordConflict extends Error {}
export class RecordCapacityError extends Error {}
export function editRecords(current:Experiment[],edit:RecordEdit){
 if('remove' in edit){
  const found=current.find(r=>r.id===edit.remove);
  if(edit.expected&&JSON.stringify(found)!==JSON.stringify(edit.expected)){
   throw new RecordConflict('另一页已删除或更改这条记录。请核对最新列表。');
  }
  return current.filter(r=>r.id!==edit.remove);
 }
 const existing=new Map(current.map(r=>[r.id,r]));
 const incoming=validateExperiments(edit.add).map(row=>{
  const prior=existing.get(row.id);
  // Importing a divergent copy must not destroy the previously saved record.
  return prior&&JSON.stringify(row)!==JSON.stringify(prior)?{...row,id:crypto.randomUUID()}:row;
 });
 const ids=new Set(incoming.map(r=>r.id));
 const next=[...incoming,...current.filter(r=>!ids.has(r.id))];
 const excess=next.length-maxExperimentRecords;
 if(excess>0)throw new RecordCapacityError('最多保存 '+maxExperimentRecords+' 条记录。请先导出备份并腾出 '+excess+' 条空间，再重试保存。');
 return next;
}
export function commitRecords(store:Storage,edit:RecordEdit){
 const key='signal-lab:records';
 const next=editRecords(validateExperiments(JSON.parse(store.getItem(key)??'[]')),edit);
 store.setItem(key,JSON.stringify(next));
 return next;
}
export function storedNotes(store:Storage):Record<string,string>{
 const notes=JSON.parse(store.getItem('signal-lab:notes')??'{}');
 if(!notes||Array.isArray(notes)||typeof notes!=='object'||Object.values(notes).some(n=>typeof n!=='string'||n.length>20000))throw Error('笔记格式错误');
 return notes;
}
export function commitNote(store:Storage,id:string,base:string,value:string){
 if(value.length>20000)throw Error('每章笔记最多 20,000 个字符');
 const notes=storedNotes(store),remote=notes[id]??'';
 if(remote!==base&&remote!==value)return {conflict:true,remote};
 if(remote!==value)store.setItem('signal-lab:notes',JSON.stringify({...notes,[id]:value}));
 return {conflict:false,remote:value};
}

// Settings are written as deltas so an old page never puts back another
// lesson's previous values. Arrays of completed IDs are sets, not counters.
export function mergeSetting(key:string,base:unknown,local:unknown,latest:unknown):unknown{
 if(key==='explorations-v1'){
  const done=(o:unknown)=>(o as {done?:unknown})?.done??[];
  return {version:1,done:mergeSetting('completed',done(base),done(local),done(latest))};
 }
 if(Array.isArray(base)&&Array.isArray(local)&&Array.isArray(latest)){
  return [...new Set([...latest.filter(id=>!base.includes(id)||local.includes(id)),...local.filter(id=>!base.includes(id))])];
 }
 if(!base||!local||!latest||typeof base!=='object'||typeof local!=='object'||typeof latest!=='object')return local;
 const before=base as Record<string,unknown>,now=local as Record<string,unknown>,result={...latest} as Record<string,unknown>;
 for(const id of new Set([...Object.keys(before),...Object.keys(now)])){
  if(JSON.stringify(before[id])===JSON.stringify(now[id]))continue;
  if(now[id]===undefined)delete result[id];
  else result[id]=key==='params'&&result[id]?mergeSetting('fields',before[id],now[id],result[id]):now[id];
 }
 return result;
}
