import { validateSchematic } from './schematic.ts';
import type { Schematic } from './schematic.ts';
import { validateNoiseConfig } from './noise.ts';
import type { NoiseConfig } from './noise.ts';

export const failureStages={
 request:'请求或连接', validation:'电路检查', prepare:'准备求解', solve:'引擎求解', read:'读取结果',
};
export type FailureStage=keyof typeof failureStages;
export type AttemptEvidence={snapshot?:Schematic;noise?:NoiseConfig;stage?:FailureStage;netlist?:string};

// A deck may only come from the backend that prepared the attempt.
// Never regenerate one from the editor or copy one from a retained waveform.
export function attemptEvidence(error:unknown,snapshot?:Schematic,noise?:NoiseConfig):AttemptEvidence{
 const diagnostic=error as {stage?:FailureStage;netlist?:unknown}|undefined;
 const stage=diagnostic?.stage&&Object.hasOwn(failureStages,diagnostic.stage)?diagnostic.stage:'request';
 const netlist=diagnostic?.netlist;
 return {stage,...(snapshot&&{snapshot:structuredClone(snapshot)}),...(noise&&{noise:structuredClone(noise)}),
  ...(typeof netlist==='string'&&netlist.length>0&&netlist.length<=2**21&&{netlist})};
}

export function readAttemptEvidence(raw:Record<string,unknown>):AttemptEvidence{
 const out:AttemptEvidence={};
 if(raw.stage!==undefined){
  if(typeof raw.stage!=='string'||!Object.hasOwn(failureStages,raw.stage))throw Error('失败阶段无效');
  out.stage=raw.stage as FailureStage;
 }
 if(raw.netlist!==undefined){
  if(typeof raw.netlist!=='string'||raw.netlist.length>2**21)throw Error('失败网表格式无效');
  out.netlist=raw.netlist;
 }
 if(raw.snapshot!==undefined)out.snapshot=validateSchematic(raw.snapshot);
 if(raw.noise!==undefined)out.noise=validateNoiseConfig(raw.noise);
 return out;
}
