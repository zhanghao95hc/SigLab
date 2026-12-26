import { validateWorkbenchCell,maxWorkbenchProjectSize } from './workbenchProject.ts';
import type { WorkbenchCell } from './workbenchProject.ts';

export const draftKey='signal-lab:workbench-recovery-v1';
export function recoverCell(raw:string,base:string|null,active:WorkbenchCell):WorkbenchCell{
 if(raw.length>maxWorkbenchProjectSize*2+512)throw Error('草稿过大');
 const saved=JSON.parse(raw);
 if(saved.base!==base||saved.cell?.id!==active.id)throw Error('已保存工程已变更，草稿不会覆盖新版本。');
 const cell=saved.cell as WorkbenchCell;
 try{return validateWorkbenchCell(cell);}catch{
  // An unfinished value such as "10e" is an editor input, not a valid SPICE
  // parameter. Restore only bounded text on known fields of the saved circuit.
  const copy=structuredClone(active);
  for(const device of copy.graph.devices){
   const row=cell.graph.devices.find(d=>d.id===device.id&&d.kind===device.kind);
   if(!row)throw Error('草稿器件已变化');
   for(const field of Object.keys(device.values)){
    const value=row.values[field];
    if(typeof value==='string'&&value.length<=40&&field!=='wave')device.values[field]=value;
   }
  }
  if(JSON.stringify(copy)!==JSON.stringify(cell))throw Error('草稿未通过校验，请导出副本。');
  return copy;
 }
}
