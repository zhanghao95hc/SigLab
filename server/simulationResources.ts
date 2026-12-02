import { freemem,totalmem } from 'node:os';
import { compileSchematic,parseEngineering } from '../src/schematic.ts';
import type { Schematic } from '../src/schematic.ts';

const MiB=1024*1024;
export function localMemoryBudget(){
 const total=totalmem(),free=freemem(),reserve=Math.min(1024*MiB,total*.15);
 const configured=Number(process.env.SIGNAL_LAB_MEMORY_MB);
 const maximumBytes=Math.max(64*MiB,Math.min(total*.5,Number.isFinite(configured)&&configured>=64?configured*MiB:total*.4));
 return {maximumBytes,availableBytes:Math.max(0,free-reserve)};
}

export function estimateSchematicMemory(graph:Schematic):number{
 try{
  const circuit=compileSchematic(graph),a=graph.analysis;
  let rows=1;
  if(a.kind==='tran')rows=Math.max(256,Math.ceil(parseEngineering(a.duration)/parseEngineering(a.maxStep))*2);
  if(a.kind==='dc')rows=Math.ceil(Math.abs((parseEngineering(a.stop)-parseEngineering(a.start))/parseEngineering(a.step)))+1;
  if(a.kind==='ac')rows=Math.ceil(Math.log10(parseEngineering(a.stop)/parseEngineering(a.start))*parseEngineering(a.points))+1;
  const columns=1+(circuit.nodes.length+circuit.currentSources.length)*(a.kind==='ac'?2:1);
  // Budget the solver plus vectors, JS numbers, JSON serialization and derived measurements.
  return Math.ceil(48*MiB+Math.max(1,Math.min(5_000_000,rows))*Math.max(2,columns)*32);
 }catch{return 128*MiB;}
}
