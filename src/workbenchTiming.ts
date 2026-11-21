import { parseEngineering } from './schematic.ts';
import type { CircuitResult } from './schematic.ts';
import type { WavePoint } from './workbenchWaveforms.ts';
export type TimingWaveform = Pick<CircuitResult,'rows'|'nodes'> & {analysis:Pick<CircuitResult['analysis'],'kind'>};

export type EdgeDirection = 'rising' | 'falling';
export type TimingEdge = { node: string; direction: EdgeDirection; threshold: string };
type EdgeWindow = { trigger: TimingEdge; occurrence: number; searchFrom: string; start: string; stop: string };
export type TimingWindow =
 | { mode: 'range'; start: string; stop: string }
 | ({ mode: 'edge' } & EdgeWindow)
 | ({ mode: 'cycle'; end: 'next' | 'opposite' | 'event'; endTrigger?: TimingEdge } & EdgeWindow);
export type TimingTarget = { value: string; band: string; hold: string };
export type ResolvedTimingWindow = { start: number; stop: number; edge?: number; endEdge?: number };

function object(raw: unknown) {
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('测量时序格式无效');
 return raw as Record<string, unknown>;
}
function field(raw: unknown, label: string) {
 if (typeof raw !== 'string' || raw.length > 40) throw Error(label + '格式无效');
 return raw.trim();
}
function engineering(raw: unknown, label: string) {
 const value = field(raw, label);
 try { parseEngineering(value); }
 catch { throw Error(label + '需要数值，可使用工程单位，如 50n'); }
 return value;
}
function validateEdge(raw: unknown): TimingEdge {
 const edge = object(raw), node = field(edge.node, '触发节点'), direction = edge.direction;
 if (!node || node === '0' || (direction !== 'rising' && direction !== 'falling')) throw Error('请选择有效的触发节点和边沿');
 return { node, direction, threshold: engineering(edge.threshold, '触发阈值') };
}

export function validateTimingWindow(raw: unknown,allowNegativeStart=false): TimingWindow {
 const window = object(raw), mode = window.mode;
 const start = engineering(window.start, '窗口起点'), stop = engineering(window.stop, '窗口终点');
 const a = parseEngineering(start), b = parseEngineering(stop);
 if (mode === 'range') {
  if ((!allowNegativeStart&&a<0)||b<=a) throw Error(allowNegativeStart?'固定范围需要起点 < 终点':'固定时间范围需要 0 ≤ 起点 < 终点');
  return { mode, start, stop };
 }
 if (mode !== 'edge' && mode !== 'cycle') throw Error('测量窗口类型无效');
 const trigger = validateEdge(window.trigger), occurrence = Number(window.occurrence);
 if (typeof window.occurrence !== 'number' || !Number.isSafeInteger(occurrence) || occurrence < 1) throw Error('边沿或周期序号需为正整数');
 const searchFrom = engineering(window.searchFrom, '开始搜索时间');
 if (parseEngineering(searchFrom) < 0) throw Error('开始搜索时间需为非负值');
 const common = { trigger, occurrence, searchFrom, start, stop };
 if (mode === 'edge') {
  if (b <= a) throw Error('触发后终点偏移必须大于起点偏移');
  return { mode, ...common };
 }
 if (a < 0 || b > 0) throw Error('周期窗口的起点偏移需非负，终点偏移需非正');
 const end = window.end;
 if (end !== 'next' && end !== 'opposite' && end !== 'event') throw Error('请选择有效的周期终止事件');
 return { mode, ...common, end, ...(end === 'event' ? {endTrigger:validateEdge(window.endTrigger)} : {}) };
}

export function validateTimingTarget(raw: unknown, measure: 'endError' | 'settlingTarget'): TimingTarget {
 const target = object(raw), value = engineering(target.value, '参考终值');
 if (measure === 'endError') return {value,band:'',hold:''};
 const band = engineering(target.band, '容差半宽'), hold = engineering(target.hold, '最短保持时间');
 if (parseEngineering(band) <= 0 || parseEngineering(hold) <= 0) throw Error('容差半宽和最短保持时间需大于零');
 return {value,band,hold};
}

// A touch or a plateau that returns to the same side is not a crossing.
export function timingEdges(result: TimingWaveform, edge: TimingEdge): number[] {
 const column = result.nodes.indexOf(edge.node)+1;
 if (!column) throw Error('当前结果中没有触发节点 '+edge.node);
 const threshold = parseEngineering(edge.threshold), wanted = edge.direction === 'rising' ? 1 : -1;
 const times: number[] = [];
 let previous: number[] | undefined, plateau: number | undefined;
 for (const row of result.rows) {
  if (!Number.isFinite(row[column])) {previous=undefined;plateau=undefined;continue;}
  const side = Math.sign(row[column]-threshold);
  if (!side) { if (previous) plateau ??= row[0]; continue; }
  if (previous && side===wanted && Math.sign(previous[column]-threshold)===-wanted) {
   times.push(plateau ?? previous[0] + (row[0]-previous[0])*(threshold-previous[column])/(row[column]-previous[column]));
  }
  previous=row;
  plateau=undefined;
 }
 return times;
}

export function resolveTimingWindow(result: TimingWaveform, raw: TimingWindow): ResolvedTimingWindow {
 if (result.analysis.kind !== 'tran' || result.rows.length < 2) throw Error('测量窗口需要完整的 TRAN 时间波形');
 const window = validateTimingWindow(raw);
 let start = parseEngineering(window.start), stop = parseEngineering(window.stop), edge: number | undefined, endEdge: number | undefined;
 if (window.mode !== 'range') {
  const from = parseEngineering(window.searchFrom);
  const edges = timingEdges(result,window.trigger).filter(time => time>=from);
  edge = edges[window.occurrence-1];
  if (edge === undefined) throw Error('未找到指定的第 '+window.occurrence+' 个触发边沿');
  start += edge;
  if (window.mode === 'edge') stop += edge;
  else {
   const next = edges[window.occurrence];
   if (window.end === 'next') endEdge=next;
   else {
    const endTrigger = window.end === 'event' ? window.endTrigger! : {...window.trigger,direction:window.trigger.direction==='rising'?'falling' as const:'rising' as const};
    endEdge = timingEdges(result,endTrigger).find(time=>time>edge! && (next===undefined||time<next));
   }
   if (endEdge === undefined) throw Error('该周期内未找到终止边沿，或周期尚未完整采集');
   stop += endEdge;
  }
 }
 const low=result.rows[0][0],high=result.rows.at(-1)![0];
 const roundoff=16*Number.EPSILON*Math.max(Math.abs(low),Math.abs(high),Math.abs(start),Math.abs(stop));
 if (start<low-roundoff || stop>high+roundoff) throw Error('测量窗口超出本次 TRAN 结果的时间范围');
 start=Math.max(start,low);stop=Math.min(stop,high);
 if (start>=stop) throw Error('扣除偏移后测量窗口为空');
 return {start,stop,edge,endEdge};
}

export function measureTimingTarget(points: WavePoint[], measure: 'endError'|'settlingTarget', analysis: CircuitResult['analysis']['kind'], unit: string, raw?: TimingTarget) {
 const metricUnit=measure==='endError'?unit:'s';
 const unavailable=(message:string)=>({value:null,unit:metricUnit,message});
 if (analysis!=='tran')return unavailable('此时序指标只适用于 TRAN');
 const last=points.at(-1),first=points[0];
 if (!first||last?.y==null)return unavailable('没有有效的窗口终点');
 let target: TimingTarget;
 try { target=validateTimingTarget(raw,measure); } catch(error) { return unavailable((error as Error).message); }
 const value=parseEngineering(target.value);
 if (measure==='endError')return {value:Math.abs(last.y-value),unit:metricUnit,message:'窗口终点相对指定参考终值的绝对误差'};
 if (points.some(point=>point.y===null))return unavailable('窗口内含未定义样本');
 const band=parseEngineering(target.band),hold=parseEngineering(target.hold);
 let outside=points.length-1;
 while (outside>=0 && Math.abs(points[outside].y!-value)<=band) outside--;
 if (outside===points.length-1)return unavailable('窗口结束时波形仍在容差带外');
 let entered=first.x;
 if (outside>=0) {
  const a=points[outside],b=points[outside+1],boundary=value+Math.sign(a.y!-value)*band;
  entered=a.x+(b.x-a.x)*(boundary-a.y!)/(b.y!-a.y!);
 }
 if (last.x-entered<hold)return unavailable('进入容差带后，连续保持时间不足');
 return {value:entered-first.x,unit:metricUnit,message:'从测量窗口起点到最后一次进入容差带，并持续满足最短保持时间'};
}
