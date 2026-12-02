import { newDevice,defaultAnalysis } from './schematic.ts';
import type { CircuitResult,Schematic,DeviceKind } from './schematic.ts';
import { validateParams } from './models.ts';
import type { Params } from './models.ts';
import { timingEdges } from './workbenchTiming.ts';
import { computeOutput,defaultOutput,sampleAt } from './workbenchWaveforms.ts';
import { continuousTrackResponse } from './continuousSampling.ts';
import type { SimulationProvenance } from './simulationProvenance.ts';
export const continuousSamplingNumerics={reltol:1e-8,abstol:1e-15,chgtol:1e-20,trtol:1} as const;

export function continuousSamplingSchematic(input:unknown):Schematic {
 const p=validateParams('sampling',input),period=1/(p.fs*1000),acq=period*p.duty/100;
 // Short pulse ramps can be merged with their preceding breakpoint by some
 // ngspice/Linux builds. Make each ramp longer than TRAN's maximum step,
 // rather than relying on platform-specific breakpoint merging tolerances.
 // PULSE width excludes its ramps: subtract one ramp to keep the interval
 // between the two half-supply switch crossings exactly equal to acq.
 const clockEdge=period*.01;
 const duration=81*period;
 const graph:Schematic={format:'signal-lab-schematic',version:3,title:'连续正弦跟踪与保持',devices:[],wires:[],labels:[],definitions:[],
  analysis:{...defaultAnalysis,kind:'tran',duration:String(duration),maxStep:String(duration/19000)}};
 const add=(kind:DeviceKind,id:string,values:Record<string,string>,nets:Record<string,string>)=>{
  const device=newDevice(kind,id,0,0);Object.assign(device.values,values);graph.devices.push(device);
  for(const[pin,name]of Object.entries(nets))graph.labels!.push({id:id+'_'+pin,name,anchor:{device:id,pin},dx:12,dy:-12});
 };
 add('V','VIN',{wave:'SIN',dc:'.5',amplitude:'.45',frequency:String(p.fin*1000)},{p:'IN',n:'0'});
 add('V','VCLK',{wave:'PULSE',low:'0',high:'1.8',delay:'1n',rise:String(clockEdge),fall:String(clockEdge),width:String(acq-clockEdge),period:String(period)},{p:'CLK',n:'0'});
 add('S','S1',{ron:String(p.ron*1000),roff:'1e15',vt:'.9',vh:'0'},{p:'IN',n:'HOLD',cp:'CLK',cn:'0'});
 add('C','CS',{value:String(p.cap*1e-12)},{p:'HOLD',n:'0'});
 add('GND','G1',{}, {p:'0'});
 return graph;
}

export function measureContinuousSampling(circuit:CircuitResult,p:Params) {
 const edge={node:'CLK',threshold:'.9',direction:'rising' as const};
 const rises=timingEdges(circuit,edge),falls=timingEdges(circuit,{...edge,direction:'falling'});
 const output=computeOutput(circuit,defaultOutput('HOLD')).points;
 const tau=p.ron*p.cap*1e-9,omega=2*Math.PI*p.fin*1000;
 let previous=.5;
 const track=(start:number,stop:number,value:number)=>{
  const alpha=Math.exp(-(stop-start)/tau),wt=omega*tau;
  const response=(time:number)=>Math.sin(omega*time)-wt*Math.cos(omega*time);
  return alpha*value+.5*(-Math.expm1(-(stop-start)/tau))+.45*(response(stop)-alpha*response(start))/(1+wt*wt);
 };
 return falls.slice(0,80).map((end,i)=>{
  const start=rises[i],time=end-1e-12;
  if(start===undefined||time<=start)throw Error('连续采样相位不完整');
  const expected=track(start,time,previous),actual=sampleAt(output,time);
  previous=track(start,end,previous);
  if(actual===null)throw Error('连续采样波形缺少相末样本');
  return {cycle:i+1,start,end,time,actual,expected,input:.5+.45*Math.sin(omega*time),error:actual-expected};
 });
}
export type ContinuousSamplingResult={
 provenance?:SimulationProvenance;
 params:Params;circuit:CircuitResult;samples:ReturnType<typeof measureContinuousSampling>;
 maxErrorV:number;warmupCycles:number;steadyResidualV:number;netlist:string;log:string;engine:string;at:string;
};
export function continuousSteadyResidual(samples:ReturnType<typeof measureContinuousSampling>,p:Params) {
 const response=continuousTrackResponse(p,p.fin*1000),omega=2*Math.PI*p.fin*1000,tau=p.ron*p.cap*1e-9,wt=omega*tau;
 const particular=(time:number)=>.5+.45*(Math.sin(omega*time)-wt*Math.cos(omega*time))/(1+wt*wt);
 return Math.max(...samples.map(s=>{
  // H describes the value at the opening edge. The actual measurement is
  // deliberately 1 ps before that edge; propagate the steady RC solution
  // backwards through that last picosecond instead of comparing two phases.
  const end=s.end,atEnd=.5+.45*response.gain*Math.sin(omega*end+response.phase);
  const steady=particular(s.time)+(atEnd-particular(end))*Math.exp((end-s.time)/tau);
  return Math.abs(s.expected-steady);
 }));
}
