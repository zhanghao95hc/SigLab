import { waveWindowInterior } from './waveDisplay.ts';
import { divideComplex } from './waveExpression.ts';
import { mosOpFields, parseEngineering } from './schematic.ts';
export const mosMetricUnits:Record<string,string>={id:'A',gm:'S',gds:'S',gmbs:'S',von:'V',vdsat:'V',vgs:'V',vds:'V',vbs:'V'};
import type { CircuitResult } from './schematic.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import { measureTimingTarget, resolveTimingWindow } from './workbenchTiming.ts';
import type { ResolvedTimingWindow } from './workbenchTiming.ts';
import { simulationProtocols,usesLegacyMeasurement } from './simulationProvenance.ts';
export type WavePoint={x:number;y:number|null};
export type ComputedOutput={spec:OutputSpec;expression:string;unit:string;metricUnit:string;points:WavePoint[];value:number|null;status:'pass'|'fail'|'info'|'unavailable';message:string;window?:ResolvedTimingWindow};
type Complex=[number,number];
const sub=(a:Complex,b:Complex):Complex=>[a[0]-b[0],a[1]-b[1]];
const historicalDivide=(a:Complex,b:Complex):Complex|null=>{const d=b[0]*b[0]+b[1]*b[1];return d<1e-30?null:[(a[0]*b[0]+a[1]*b[1])/d,(a[1]*b[0]-a[0]*b[1])/d];};
export function outputExpression(o:OutputSpec){if(o.kind==='mos')return`${o.reference}(${o.positive}) · OP`;const voltage=o.negative&&o.negative!=='0'?`V(${o.positive},${o.negative})`:`V(${o.positive})`;const base=o.kind==='current'?`I(${o.positive})`:o.kind==='gain'?`${voltage}/V(${o.reference})`:voltage;return o.display==='real'?base:`${o.display}(${base})`;}
export function defaultOutput(node:string,id='probe'):OutputSpec{return{id,label:`V(${node})`,kind:'voltage',positive:node,negative:'0',reference:'',display:'mag',enabled:true,measure:'last',lower:'',upper:''};}
export function sampleAt(points:WavePoint[],x:number,log=false):number|null{
 if(!points.length||!Number.isFinite(x))return null;
 const end=points.length-1,first=points[0].x,last=points[end].x;
 if(!Number.isFinite(first)||!Number.isFinite(last)||x<Math.min(first,last)||x>Math.max(first,last))return null;
 // Search in ascending order without copying a descending sweep. Duplicate x
 // values keep the same tie break as a lower bound on the reversed array.
 const descending=first>last;
 let lo=0,hi=end;
 while(lo<hi){
  const mid=(lo+hi)>>1,position=points[descending?end-mid:mid].x;
  if(position<x)lo=mid+1;else hi=mid;
 }
 const index=descending?end-lo:lo,b=points[index];
 if(!Number.isFinite(b.x)||b.y===null||!Number.isFinite(b.y))return null;
 if(b.x===x)return b.y;
 const a=points[descending?index+1:index-1];
 if(!Number.isFinite(a.x)||a.y===null||!Number.isFinite(a.y))return null;
 const start=log?Math.log10(a.x):a.x,span=(log?Math.log10(b.x):b.x)-start;
 const offset=(log?Math.log10(x):x)-start;
 const value=span===0?b.y:a.y+(b.y-a.y)*offset/span;
 return Number.isFinite(value)?value:null;
}
export function clipWave(points:WavePoint[],start:number,stop:number,log=false):WavePoint[] {
 if(!points.length||!Number.isFinite(start)||!Number.isFinite(stop)||start>=stop)throw Error('测量范围无效');
 const first=points[0].x,last=points.at(-1)!.x;
 if(start<Math.min(first,last)||stop>Math.max(first,last))throw Error('测量范围超出原始数据');
 const interior=waveWindowInterior(points,start,stop);
 return [{x:start,y:sampleAt(points,start,log)},...interior,{x:stop,y:sampleAt(points,stop,log)}];
}
export function measureWave(points:WavePoint[],measure:OutputSpec['measure'],analysis:CircuitResult['analysis']['kind'],unit:string,measurementVersion:string=simulationProtocols.measurement):{value:number|null;unit:string;message:string}{
 if(measure==='endError'||measure==='settlingTarget')return measureTimingTarget(points,measure,analysis,unit);
 const timeMeasure=measure==='rise'||measure==='settling',metricUnit=timeMeasure?'s':measure==='bandwidth'?'Hz':unit;
 if(!points.length)return{value:null,unit:metricUnit,message:'没有有效数值'};
 if(timeMeasure&&analysis!=='tran')return{value:null,unit:metricUnit,message:'时间测量只适用于 TRAN'};
 if(!points.every((p):p is {x:number;y:number}=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return{value:null,unit:metricUnit,message:'含缺失或未定义样本，不能据此判定指标'};
 const values=points,first=values[0],last=values.at(-1)!;
 if(measure==='zero'){
  if(analysis!=='dc')return{value:null,unit:'V',message:'零交点只用于 DC 电压扫描'};
  const crossings:number[]=[];for(let i=0;i<values.length;i++){const b=values[i],a=values[i-1];if(a&&a.y===0&&b.y===0)return{value:null,unit:'V',message:'存在零值平台，不能唯一确定失调'};if(b.y===0)crossings.push(b.x);else if(a&&a.y*b.y<0)crossings.push(a.x+(b.x-a.x)*(-a.y)/(b.y-a.y));}
  const unique=[...new Set(crossings)];return{value:unique.length===1?unique[0]:null,unit:'V',message:unique.length===1?'DC 相邻扫点线性插值；符号为使差分输出为零所需的输入电压':unique.length?'有多个零交点，失调不唯一':'扫描范围内没有零交点，请扩大输入扫描范围'};
 }
 if(measure==='last')return{value:last.y,unit:metricUnit,message:''};
 if(measure==='min'||measure==='max'||measure==='p2p'){let min=Infinity,max=-Infinity;for(const {y} of values){min=Math.min(min,y);max=Math.max(max,y);}return{value:measure==='min'?min:measure==='max'?max:max-min,unit:metricUnit,message:''};}
 if(measure==='mean'||measure==='rms'){
  let area=0,span=0;for(let i=1;i<values.length;i++){const a=values[i-1],b=values[i],dx=Math.abs(b.x-a.x);area+=dx*(measure==='rms'?(a.y*a.y+a.y*b.y+b.y*b.y)/3:(a.y+b.y)/2);span+=dx;}
  const average=span?area/span:measure==='rms'?first.y*first.y:first.y;
  return{value:measure==='rms'?Math.sqrt(Math.max(0,average)):average,unit:metricUnit,message:'按原始横轴积分；RMS 以分段线性波形计算'};
 }
 const cross=(level:number,from=0)=>{for(let i=Math.max(1,from);i<values.length;i++){const a=values[i-1],b=values[i];if(a.y<level&&b.y>=level)return a.x+(b.x-a.x)*(level-a.y)/(b.y-a.y);}return null;};
 if(measure==='rise'){
  const span=last.y-first.y;if(span<=1e-15)return{value:null,unit:metricUnit,message:'窗口起止值未构成正向上升'};const a=cross(first.y+.1*span),b=cross(first.y+.9*span);
  return{value:a===null||b===null?null:b-a,unit:metricUnit,message:'以窗口起止值定义 10–90%，适用于单次正向建立过程'};
 }
 if(measure==='settling'){
  const legacy=measurementVersion==='signal-lab-measurements-v1';
  if(!legacy&&measurementVersion!=='signal-lab-measurements-v2'&&measurementVersion!==simulationProtocols.measurement)return{value:null,unit:metricUnit,message:'无法按该历史测量协议计算建立时间，请重新运行 TRAN'};
  if(!legacy&&last.x<=first.x)return{value:null,unit:metricUnit,message:'建立时间需要正的测量窗口时长'};
  const amplitude=Math.abs(last.y-first.y),band=.02*amplitude;if(amplitude<=1e-15)return{value:null,unit:metricUnit,message:'窗口起止值相同，无法定义建立带'};
  const low=last.y-band,high=last.y+band;
  let outside=values.length-2;
  for(;outside>=0;outside--){
   const y=values[outside].y;
   if(legacy?Math.abs(y-last.y)>band:y<low||y>high)break;
  }
  if(outside<0)return{value:0,unit:metricUnit,message:'整个窗口均在末值 2% 带内'};
  const a=values[outside],b=values[outside+1],edge=a.y<last.y?low:high;
  const offset=(b.x-a.x)*(edge-a.y)/(b.y-a.y),span=last.x-first.x;
  // v1 reports interpolated entry but requires a sampled point to start the hold.
  // v2 uses the same crossing for both, even across a long adaptive time step.
  const held=legacy?last.x-b.x:last.x-a.x-offset;
  const roundoff=legacy?0:16*Number.EPSILON*span;
  if(held+roundoff<span*.05)return{value:null,unit:metricUnit,message:legacy?'历史测量 v1 按带内采样点计算，末端保持窗口不足 5%':'末端保持窗口不足 5%，请延长 TRAN 后再判断'};
  return{value:legacy?a.x+offset-first.x:a.x-first.x+offset,unit:metricUnit,message:'相对窗口起点、以末值为目标；含输入延迟，应延长窗口复核'};
 }
 if(analysis!=='ac'||unit!=='dB')return{value:null,unit:'Hz',message:'带宽测量需要 AC 电压增益的 dB 输出'};
 const threshold=first.y-3;for(let i=1;i<values.length;i++){const a=values[i-1],b=values[i];if(a.y>threshold&&b.y<=threshold){const ratio=(threshold-a.y)/(b.y-a.y);return{value:10**(Math.log10(a.x)+(Math.log10(b.x)-Math.log10(a.x))*ratio),unit:'Hz',message:'相对于扫频起点增益的首次 −3 dB 交点'};}}
 return{value:null,unit:'Hz',message:'扫频窗口内未达到起点参考 −3 dB'};
}
export function computeOutput(result:CircuitResult,spec:OutputSpec):ComputedOutput{
 if(spec.kind==='mos'){
  const unit=mosMetricUnits[spec.reference]||'',mos=result.mosOperatingPoints.find(m=>m.path===spec.positive),valid=mosOpFields.includes(spec.reference as typeof mosOpFields[number])&&!!mos&&spec.measure==='last';
  const value=valid?mos!.values[spec.reference as typeof mosOpFields[number]]:null;let status:ComputedOutput['status']=value===null?'unavailable':'info',message=valid?'来自分析前 OP，不随 TRAN 游标变化':'MOS 实例/参数不存在，或测量未选择末值';
  try{const low=spec.lower.trim()?parseEngineering(spec.lower):null,high=spec.upper.trim()?parseEngineering(spec.upper):null;if(low!==null&&high!==null&&low>high)throw Error('目标下限大于上限');if(value!==null&&(low!==null||high!==null))status=(low===null||value>=low)&&(high===null||value<=high)?'pass':'fail';}catch(e){status='unavailable';message=(e as Error).message;}
  return{spec,expression:outputExpression(spec),unit,metricUnit:unit,points:value===null?[]:[{x:0,y:value}],value,status,message};
 }
 const ac=result.analysis.kind==='ac',display=ac?spec.display:'real';
 const baseUnit=spec.kind==='current'?'A':spec.kind==='gain'?'V/V':'V',unit=display==='phase'?'°':display==='db'?spec.kind==='gain'?'dB':spec.kind==='current'?'dBA':'dBV':baseUnit;
 const empty=(message:string):ComputedOutput=>({spec,expression:outputExpression({...spec,display}),unit,metricUnit:unit,points:[],value:null,status:'unavailable',message});
 if(spec.kind==='gain'&&!ac)return empty('电压增益仅用于 AC 小信号分析');
 const index=(name:string)=>name==='0'?-1:result.nodes.indexOf(name);
 if(spec.kind!=='current'&&(!spec.positive||index(spec.positive)<0&&spec.positive!=='0'||spec.negative&&index(spec.negative)<0&&spec.negative!=='0'))return empty('电压节点不在本次结果中');
 const referenceNodes=spec.reference.split(',');if(spec.kind==='gain'&&(!spec.reference||referenceNodes.length>2||referenceNodes.every(n=>n==='0')||referenceNodes.some(n=>n!=='0'&&index(n)<0)))return empty('增益输入参考节点不存在或差分参考为零');
 const sourceIndex=result.branchCurrents?.sources.indexOf(spec.positive)??-1;
 if(spec.kind==='current'&&sourceIndex<0)return empty('本次结果未保存该顶层电压源电流；旧结果需重新运行');
 // Resolve topology once per output, including both ends of a differential reference.
 const plus=index(spec.positive),minus=spec.negative?index(spec.negative):-1;
 const refPlus=index(referenceNodes[0]),refMinus=referenceNodes[1]?index(referenceNodes[1]):-1;
 const voltage=(row:number[],i:number):Complex=>i<0?[0,0]:[row[i*2+1],row[i*2+2]];
 const historical=usesLegacyMeasurement(result.provenance?.measurementVersion);
 const divide=historical?historicalDivide:divideComplex;
 let priorPhase:number|null=null;
 const points=result.rows.map((row,i)=>{
  if(!ac){
   const y=spec.kind==='current'?result.branchCurrents!.rows[i][sourceIndex+1]:
    (plus<0?0:row[plus+1])-(minus<0?0:row[minus+1]);
   return {x:row[0],y:Number.isFinite(y)?y:null};
  }
  let value:Complex|null=spec.kind==='current'?
   [result.branchCurrents!.rows[i][sourceIndex*2+1],result.branchCurrents!.rows[i][sourceIndex*2+2]]:
   sub(voltage(row,plus),voltage(row,minus));
  if(spec.kind==='gain')value=divide(value,sub(voltage(row,refPlus),voltage(row,refMinus)));
  let y:number|null=null;
  if(value){const magnitude=Math.hypot(...value);y=display==='real'?value[0]:display==='mag'?magnitude:display==='db'?(magnitude>0?20*Math.log10(magnitude):null):magnitude>(historical?1e-30:0)?Math.atan2(value[1],value[0])*180/Math.PI:null;
   if(display==='phase'&&y!==null){if(priorPhase!==null)y+=360*Math.round((priorPhase-y)/360);priorPhase=y;}}
  if(!historical&&display==='phase'&&!Number.isFinite(y))priorPhase=null;
  return{x:row[0],y:y!==null&&Number.isFinite(y)?y:null};
 });
 let window:ResolvedTimingWindow|undefined;
 let measured=points, windowError='';
 if(spec.window){
  try{
   window=resolveTimingWindow(result,spec.window);
   const {start,stop}=window;
   measured=clipWave(points,start,stop);
  }catch(error){windowError=(error as Error).message;}
 }
 const timeUnit= spec.measure==='rise'||spec.measure==='settling'||spec.measure==='settlingTarget'?'s':unit;
 let measurement;
 if(windowError)measurement={value:null,unit:timeUnit,message:windowError};
 else if(spec.measure==='endError'||spec.measure==='settlingTarget')measurement=measureTimingTarget(measured,spec.measure,result.analysis.kind,unit,spec.target);
 else if(spec.measure==='zero'&&(result.analysis.kind!=='dc'||result.snapshot.devices.find(d=>d.id===result.analysis.source)?.kind!=='V'||display!=='real'))
  measurement={value:null,unit:'V',message:'输入失调需 DC 电压源扫描及实数电压输出'};
 else measurement=measureWave(measured,spec.measure,result.analysis.kind,unit,result.provenance?.measurementVersion);
 if(measurement.value!==null&&!Number.isFinite(measurement.value))measurement={...measurement,value:null,message:'数值范围溢出，无法判定指标'};
 let status:ComputedOutput['status']=measurement.value===null?'unavailable':'info',message=measurement.message;
 try{const low=spec.lower.trim()?parseEngineering(spec.lower):null,high=spec.upper.trim()?parseEngineering(spec.upper):null;if(low!==null&&high!==null&&low>high)throw Error('目标下限大于上限');if(measurement.value!==null&&(low!==null||high!==null))status=(low===null||measurement.value>=low)&&(high===null||measurement.value<=high)?'pass':'fail';}
 catch(e){status='unavailable';message=e instanceof Error?e.message:'目标范围无效';}
 return{spec,expression:outputExpression({...spec,display}),unit,metricUnit:measurement.unit,points,value:measurement.value,status,message,...(window?{window}:{})};
}
export function outputMetricMessage(output:ComputedOutput) {
 if(!output.window)return output.message;
 const {start,stop}=output.window,number=(x:number)=>x.toExponential(6);
 const window='测量窗口 '+number(start)+' ～ '+number(stop)+' s';
 return output.message?window+' · '+output.message:window;
}
export function outputCsv(outputs:ComputedOutput[]){
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 const blocks=['output,expression,unit,x,y'];
 for(const output of outputs){
  if(!output.points.length)continue;
  const prefix=[quote(output.spec.label.replace(/^(?=[=+@-])/,"'")),quote(output.expression),quote(output.unit)].join(',')+',';
  blocks.push(output.points.map(point=>prefix+point.x+','+(point.y??'')).join('\n'));
 }
 return blocks.join('\n');
}
