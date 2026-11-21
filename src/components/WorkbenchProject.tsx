import { useEffect, useRef, useState } from 'react';
import { schematicExample } from '../schematic';
import type { Schematic, SubcircuitDefinition } from '../schematic';
import { download, readStored } from '../storage';
import { defaultExperiment, schematicDesignKey, validateTestPresets } from '../workbenchExperiment';
import type { ExperimentSetup } from '../workbenchExperiment';
import { maxProjectCells, maxWorkbenchProjectSize, serializeWorkbenchProject, validateWorkbenchCell, validateWorkbenchProject, workbenchProjectName } from '../workbenchProject';
import type { WorkbenchCell, WorkbenchProject as Project } from '../workbenchProject';

type Props = {
 project: Project|null;
 graph: Schematic;
 setup: ExperimentSetup;
 library: SubcircuitDefinition[];
 dirty: boolean;
 busy: boolean;
 onClose: () => void;
 onSave: (project: Project, reopen: boolean) => void;
 onReload: () => void;
 onExport: () => Project;
};
export function newProjectCell(graph: Schematic, setup = defaultExperiment(graph)): WorkbenchCell {
 return validateWorkbenchCell({ id: crypto.randomUUID(), graph, setup });
}
export function WorkbenchProject({project,graph,setup,library,dirty,busy,onClose,onSave,onReload,onExport}:Props) {
 const [name,setName]=useState(project?.name ?? '我的电路项目');
 const [message,setMessage]=useState('');
 const [pending,setPending]=useState<Project|null>(null);
 const [removing,setRemoving]=useState<string|null>(null);
 const [reading,setReading]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(() => {
  const el=dialog.current!;
  el.showModal();
  return () => el.close();
 },[]);
 function perform(action: () => void) {
  try { action(); setMessage(''); }
  catch (error) { setMessage((error as Error).message); }
 }
 function create() {
  const cell=newProjectCell(graph,setup);
  const presets=readStored<ExperimentSetup[]>('schematic-test-presets-v1',[],validateTestPresets);
  cell.tests=presets.filter(test=>test.designKey===schematicDesignKey(cell.graph));
  onSave({format:'signal-lab-workbench-project',version:1,name:workbenchProjectName(name),active:cell.id,cells:[cell],library},true);
  onClose();
 }
 function add(copy: boolean) {
  if (!project || project.cells.length >= maxProjectCells) throw Error(`项目最多 ${maxProjectCells} 个电路单元`);
  const next=copy?{...graph,title:(graph.title || '未命名电路').slice(0,94)+' · 副本'}:{...schematicExample('blank'),title:`新电路 ${project.cells.length+1}`};
  const cell=newProjectCell(next,copy?setup:undefined);
  if(copy)cell.tests=project.cells.find(item=>item.id===project.active)?.tests;
  onSave({...project,active:cell.id,cells:[...project.cells,cell]},true);
  onClose();
 }
 async function load(file?: File) {
  if (!file) return;
  setReading(true);setPending(null);setMessage('');
  try {
   if(file.size>maxWorkbenchProjectSize)throw Error('工作台工程文件最多 2 MiB');
   setPending(validateWorkbenchProject(JSON.parse(await file.text())));
  } catch(error) { setMessage('导入失败：'+(error as Error).message); }
  finally { setReading(false); }
 }
 const blocked=busy||dirty;
 const active=project?.cells.find(cell=>cell.id===project.active);
 return <dialog className="sch-cell-dialog wb-project-dialog" ref={dialog} aria-labelledby="wb-project-title" onCancel={e=>{e.preventDefault();onClose();}} onKeyDown={e=>e.stopPropagation()}>
  <header><h2 id="wb-project-title">工作台工程</h2><button onClick={onClose}>关闭工程面板</button></header>
  <p>在一个工程内管理多个原理图、各自的命名测试和子电路库。选中单元后可继续编辑并运行 ngspice。</p>
  <div className="button-row">
   <label>工程名称<input aria-label="工程名称" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/></label>
   {project?<button disabled={blocked||name===project.name} onClick={()=>perform(()=>onSave({...project,name:workbenchProjectName(name)},false))}>保存工程名称</button>:
    <button disabled={busy} className="sch-run" onClick={()=>perform(create)}>用当前电路创建工程</button>}
  </div>
  {project&&<>
   <h3>电路单元 · {project.cells.length}/{maxProjectCells}</h3>
   <ul className="wb-project-cells" aria-label="工程电路单元">{project.cells.map(cell=><li key={cell.id}>
    <button aria-current={cell.id===project.active?'true':undefined} disabled={blocked||cell.id===project.active} onClick={()=>perform(()=>{onSave({...project,active:cell.id},true);onClose();})}>{cell.graph.title||'未命名电路'}</button>
    <span>{cell.id===project.active?'当前 · ':''}{cell.graph.devices.length} 个器件 · {cell.tests?.length??0} 个命名测试</span>
    <button disabled={blocked||project.cells.length===1} aria-label={`移除电路 ${cell.graph.title}`} onClick={()=>setRemoving(cell.id)}>移除</button>
   </li>)}</ul>
   {removing&&<div className="wb-project-notice" role="status"><p>从当前工程移除「{project.cells.find(cell=>cell.id===removing)?.graph.title}」及其命名测试。</p><div className="button-row">
    <button disabled={blocked} onClick={()=>perform(()=>{const cells=project.cells.filter(cell=>cell.id!==removing),active=project.active===removing?cells[0].id:project.active;onSave({...project,cells,active},active!==project.active);setRemoving(null);})}>确认移除电路</button>
    <button onClick={()=>setRemoving(null)}>取消移除</button></div></div>}
   <div className="button-row"><button disabled={blocked||project.cells.length>=maxProjectCells} onClick={()=>perform(()=>add(false))}>新建工程电路</button><button disabled={blocked||project.cells.length>=maxProjectCells} onClick={()=>perform(()=>add(true))}>将当前电路另存为单元</button></div>
   <p>当前测试「{active?.setup.name}」 · 工程库 {project.library.length} 个定义。命名测试在仿真控制台的「测试工程」页保存。</p>
  </>}
  <div className="button-row">
   <button disabled={!project} onClick={()=>perform(()=>download('signal-lab-workbench-project.json',serializeWorkbenchProject(onExport()),'application/json'))}>导出工作台工程</button>
   <label className="wb-import-button">导入工作台工程<input aria-label="工作台工程文件" type="file" accept=".json,application/json" disabled={busy||reading} onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/></label>
   <button disabled={blocked} onClick={()=>perform(()=>{onReload();onClose();})}>重新读取本机工程</button>
  </div>
  {pending&&<div className="wb-project-notice"><p>已校验「{pending.name}」，含 {pending.cells.length} 个原理图和 {pending.library.length} 个子电路定义。确认后将替换当前工程。</p><div className="button-row"><button disabled={blocked} onClick={()=>perform(()=>{onSave(pending,true);onClose();})}>替换为导入工程</button><button onClick={()=>setPending(null)}>取消导入</button></div></div>}
  {dirty&&<p className="wb-project-notice" role="status">当前编辑还未保存。修正参数或恢复已保存的原理图后可切换单元。</p>}
  {message&&<p className="sch-error" role="alert">{message}</p>}
 </dialog>;
}
