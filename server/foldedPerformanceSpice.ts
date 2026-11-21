import { simulateSchematic } from './schematicSpice.ts';
import { acPerformanceRows, defaultPerformanceConfig, performanceBenchPlan, performanceDc, offsetMetric, transientMetrics, validatePerformanceConfig } from '../src/foldedPerformance.ts';
import type { FoldedPerformanceResult, PerformanceBench, PerformanceConfig } from '../src/foldedPerformance.ts';
import type { Params } from '../src/models.ts';
import type { CircuitResult } from '../src/schematic.ts';
export async function simulateFoldedPerformance(params:Params,raw:PerformanceConfig=defaultPerformanceConfig,engine?:string|null):Promise<FoldedPerformanceResult>{
 const config=validatePerformanceConfig(raw),plan=performanceBenchPlan(params,config),benches:FoldedPerformanceResult['benches']=[];
 const solve=async(bench:PerformanceBench)=>{const r=await simulateSchematic(bench.graph,engine,bench.noise);benches.push({...bench,graph:r.snapshot,netlist:r.netlist,log:r.log,mosOperatingPoints:r.mosOperatingPoints,at:r.at});return r;};
 const circuit=await solve(plan[0]);let extra:Partial<FoldedPerformanceResult>={};
 if(config.mode==='ac'){
  const common=await solve(plan[1]),plus=await solve(plan[2]),minus=await solve(plan[3]);extra.ac=acPerformanceRows(circuit,common,plus,minus);
 }else if(config.mode==='offset'){extra.offset=offsetMetric(circuit);}
 else if(config.mode==='transient'){
  const target=await solve(plan[1]);extra.transient=transientMetrics(circuit,target.operatingPoint.OUTP-target.operatingPoint.OUTN,config.stepMv/1000);
 }else if(config.mode==='icmr'){
  const ri=circuit.nodes.indexOf('OUTP')*2+1,rj=circuit.nodes.indexOf('OUTN')*2+1,refGain=Math.hypot(circuit.rows[0][ri]-circuit.rows[0][rj],circuit.rows[0][ri+1]-circuit.rows[0][rj+1]);extra.icmr=[];
  for(const bench of plan.slice(1)){const inputCommon=Number(bench.graph.devices.find(d=>d.id==='VICM')!.values.dc),r=await solve(bench),dc=performanceDc(r),pi=r.nodes.indexOf('OUTP')*2+1,ni=r.nodes.indexOf('OUTN')*2+1,gain=Math.hypot(r.rows[0][pi]-r.rows[0][ni],r.rows[0][pi+1]-r.rows[0][ni+1]);extra.icmr.push({inputCommon,outputCommon:dc.outputCommon,gainDb:gain>1e-15?20*Math.log10(gain):null,nonSaturated:dc.nonSaturated.length,qualified:dc.nonSaturated.length===0&&refGain>1e-12&&gain>=refGain/Math.sqrt(2)});}
 }
 return{at:new Date().toISOString(),engine:'ngspice',params,config,circuit,dc:performanceDc(circuit),...extra,netlist:circuit.netlist,log:benches.map(b=>'=== '+b.name+' ===\n'+b.log).join('\n'),benches};
}
