import { validateSchematic, validateSubcircuitDefinitions } from './schematic.ts';
import type { Schematic, SubcircuitDefinition } from './schematic.ts';
import { validateExperiment, validateTestPresets } from './workbenchExperiment.ts';
import type { ExperimentSetup } from './workbenchExperiment.ts';

export const workbenchProjectKey = 'workbench-project-v1';
export const maxProjectCells = 12;
export const maxWorkbenchProjectSize = 2 * 1024 * 1024;
export type WorkbenchCell = { id: string; graph: Schematic; setup: ExperimentSetup; tests?: ExperimentSetup[] };
export type WorkbenchProject = {
 format: 'signal-lab-workbench-project';
 version: 1;
 name: string;
 active: string;
 cells: WorkbenchCell[];
 library: SubcircuitDefinition[];
};

export function workbenchProjectName(raw: unknown) {
 if (typeof raw !== 'string' || !raw.trim() || raw.length > 60) throw Error('项目名需要 1 到 60 个字符');
 return raw.trim();
}

export function validateWorkbenchCell(cell: WorkbenchCell): WorkbenchCell {
 return { id: cell.id, graph: validateSchematic(cell.graph), setup: validateExperiment(cell.setup), ...(cell.tests === undefined ? {} : { tests: validateTestPresets(cell.tests) }) };
}

export function serializeWorkbenchProject(project: WorkbenchProject) {
 const raw = JSON.stringify(project);
 if (new TextEncoder().encode(raw).length > maxWorkbenchProjectSize) throw Error('工作台工程最多 2 MiB');
 return raw;
}

export function validateWorkbenchProject(raw: unknown): WorkbenchProject {
 const project = raw as WorkbenchProject;
 if (!project || project.format !== 'signal-lab-workbench-project' || project.version !== 1) throw Error('工作台工程文件格式无效');
 if (!Array.isArray(project.cells) || project.cells.length < 1 || project.cells.length > maxProjectCells) throw Error(`工程需要 1 到 ${maxProjectCells} 个电路单元`);
 const ids = new Set<string>();
 const cells = project.cells.map(cell => {
  if (!cell || typeof cell.id !== 'string' || !/^[a-z0-9-]{1,48}$/.test(cell.id) || ids.has(cell.id)) throw Error('工程电路标识无效或重复');
  ids.add(cell.id);
  return validateWorkbenchCell(cell);
 });
 if (!ids.has(project.active)) throw Error('工程缺少当前电路单元');
 const normalized: WorkbenchProject = { format: project.format, version: 1, name: workbenchProjectName(project.name), active: project.active, cells, library: validateSubcircuitDefinitions(project.library) };
 serializeWorkbenchProject(normalized);
 return normalized;
}

export function instanceUsage(cells: { graph: Schematic; id: string }[], definition: SubcircuitDefinition) {
 const uses: { cell: string; id: string; path: string; sameDefinition: boolean }[] = [];
 for (const { id, graph } of cells) {
  const definitions = new Map(graph.definitions?.map(cell => [cell.id, cell]));
  const visit = (devices: Schematic['devices'], path: string[]) => {
   if (path.length >= 6) return;
   for (const device of devices) {
    const child = device.cell ? definitions.get(device.cell) : undefined;
    if (!child) continue;
    const next = [...path, device.id];
    if (child.id === definition.id) uses.push({ id, cell: graph.title, path: next.join(' / '), sameDefinition: JSON.stringify(child) === JSON.stringify(definition) });
    visit(child.devices,next);
   }
  };
  visit(graph.devices,[]);
 }
 return uses;
}
