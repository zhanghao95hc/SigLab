import { randomUUID } from 'node:crypto';
import { validateCourseValidationRequest,coursePresets,courseValidationVersion,courseValidationSimulation,courseValidationSignals,courseValidationChecks,evaluateCourseValidation } from '../src/courseValidation.ts';
import type { CourseValidationReport } from '../src/courseValidation.ts';
import { archivedCourseSignalSets } from '../src/courseSignals.ts';
import { parseEngineering } from '../src/schematic.ts';
import { simulationProvenance } from './simulationProvenance.ts';
import { findSpice } from './spice.ts';
import { validateSimulationProvenance } from '../src/simulationProvenance.ts';

export async function simulateCourseValidation(raw:unknown,run:(endpoint:string,payload:Record<string,unknown>)=>Promise<unknown>):Promise<CourseValidationReport> {
 const request=validateCourseValidationRequest(raw),preset=coursePresets[request.lesson].find(p=>p.id===request.presetId)!;
 const id=randomUUID(),simulation=courseValidationSimulation(request);
 const result=simulation?await run(simulation.endpoint,simulation.payload) as Record<string,unknown>:null;
 const data=courseValidationSignals(request,simulation,result,id),checks=courseValidationChecks(request,data,result);
 const first=checks[0];
 data.positive=first.spec.positive;data.negative=first.spec.negative;data.window=first.spec.window;
 if(first.spec.target&&!data.reference)data.reference={value:parseEngineering(first.spec.target.value),description:first.explanation};
 const sampledData=result&&simulation?.endpoint==='/api/sampling-continuous'?archivedCourseSignalSets('sampling',{id,endpoint:simulation.endpoint,payload:simulation.payload,at:String(result.at),result})[1]:undefined;
 const provenance=result?.provenance?validateSimulationProvenance(result.provenance):await simulationProvenance(simulation?await findSpice():null);
 return {version:courseValidationVersion,id,at:new Date().toISOString(),request,preset,data,provenance,...evaluateCourseValidation(data,checks),
  ...(sampledData?{sampledData}:{}),
  engine:result?String(result.engine):'行为级数值模型',netlist:result?String(result.netlist):'',
  log:result?String(result.log):'[行为级数值模型]\n未调用 SPICE；使用课程参数和完整模型向量。\n'+preset.limitations};
}
