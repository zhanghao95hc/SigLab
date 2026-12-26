import { usesLegacyMeasurement } from './simulationProvenance.ts';
import type { CircuitResult } from './schematic.ts';
import { parseEngineering } from './schematic.ts';
import { expressionWave } from './waveExpression.ts';
import { validateCalculations } from './waveCalculationSpec.ts';
import type { CalcDefinition } from './waveCalculationSpec.ts';
import { clipWave, measureWave } from './workbenchWaveforms.ts';
import type { WavePoint } from './workbenchWaveforms.ts';
import { resolveTimingWindow, timingEdges } from './workbenchTiming.ts';
import type { ResolvedTimingWindow } from './workbenchTiming.ts';
import { measureScIntegrator } from './schematicExamples.ts';

export type CalcResult={definition:CalcDefinition;operands:{kind:"V"|"I";name:string}[];points:WavePoint[];unit:string;metricUnit:string;value:number|null;message:string;window?:ResolvedTimingWindow;marker?:number;target?:number};

export function evaluateCalculation(result:CircuitResult,definition:CalcDefinition):CalcResult {
 const out:CalcResult={definition,operands:[],points:[],unit:'',metricUnit:'',value:null,message:''};
 try{
  const [d]=validateCalculations([definition]);
  if(result.analysis.kind!==d.analysis||result.noise)throw Error('此表达式需要 '+d.analysis.toUpperCase()+' 的原始波形。');
  if(result.rows.length<2)throw Error('至少需要两个横轴样本。');
  const wave=expressionWave(result,d.formula,d.projection);
  Object.assign(out,wave);
  const first=wave.points[0].x,last=wave.points.at(-1)!.x;
  const win=d.window===undefined?{start:Math.min(first,last),stop:Math.max(first,last)}:d.window.mode==='range'?{start:parseEngineering(d.window.start),stop:parseEngineering(d.window.stop)}:resolveTimingWindow(result,d.window);
  // A log sweep can finish a few ULPs below the requested final frequency.
  if(d.window?.mode==='range'){
   const lo=Math.min(first,last),hi=Math.max(first,last);
   if(Math.abs(lo-win.start)<=256*Number.EPSILON*Math.max(Math.abs(lo),Math.abs(win.start)))win.start=lo;
   if(Math.abs(hi-win.stop)<=256*Number.EPSILON*Math.max(Math.abs(hi),Math.abs(win.stop)))win.stop=hi;
  }
  // Before v3 the default window was sorted in ascending axis order.
  const historical=usesLegacyMeasurement(result.provenance?.measurementVersion);
  const inSolveOrder=!d.window&&d.metric==='last'&&!historical;
  const points=inSolveOrder?wave.points:clipWave(wave.points,win.start,win.stop,d.analysis==='ac');
  out.window=win;out.metricUnit=wave.unit;
  if(points.some(p=>p.y===null))throw Error('窗口内含未定义样本，请检查分母、信号和显示单位。');
  if(d.metric==='integral'){
   let area=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];area+=(b.x-a.x)*(b.y!+a.y!)/2;}
   out.value=area;out.metricUnit=wave.unit==='A'?'C':wave.unit==='1'?'s':wave.unit+'·s';
  }else if(d.metric==='rising'||d.metric==='falling'){
   const rows=wave.points.map(p=>[p.x,p.y??NaN]);
   const crossings=timingEdges({rows,nodes:['expr'],analysis:result.analysis},{node:'expr',direction:d.metric,threshold:d.level});
   const edge=crossings.find(time=>time>=win.start&&time<=win.stop);
   if(edge===undefined)throw Error('该窗口内没有所选方向的阈值交点。');
   out.value=edge;out.marker=edge;out.metricUnit='s';
  }else if(d.metric==='endError'){
   let target=parseEngineering(d.level);
   if(d.reference==='sc-step'){
    const samples=measureScIntegrator(result,d.scRoles);
    const k=samples.findIndex(s=>Math.abs(s.time-win.stop)<=Math.max(1e-18,Math.abs(win.stop)*1e-10));
    if(k<1||wave.unit!=='V')throw Error('步进参考需要完整的前一周期和当前 φ2 相末的输出电压。');
    target=samples[k-1].output+samples[k].ideal;
   }
   out.target=target;out.value=Math.abs(points.at(-1)!.y!-target);out.marker=win.stop;
  }else{
   const measured=measureWave(points,d.metric,d.analysis,d.metric==='bandwidth'?'dB':wave.unit);
   out.value=measured.value;out.metricUnit=measured.unit;out.message=measured.message;
   if(d.metric==='bandwidth'&&out.value!==null)out.marker=out.value;
   if(d.metric==='last')out.marker=points.at(-1)!.x;
  }
  if(out.value!==null&&!Number.isFinite(out.value))throw Error('运算结果超出数值范围。');
 }catch(e){out.value=null;out.message=(e as Error).message;}
 return out;
}

