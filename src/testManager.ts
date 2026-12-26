import { experimentJobs, nominalGraph, schematicDesignKey, validateExperiment } from './workbenchExperiment.ts';
import type { ExperimentSetup } from './workbenchExperiment.ts';
import type { Schematic } from './schematic.ts';
import { compileNoise } from './noise.ts';

export const batchOnly=(s:ExperimentSetup)=>s.sweep.enabled||!!s.monteCarlo?.enabled;
export function testKinds(s:ExperimentSetup) {
 const kinds=s.analyses.filter(a=>a.enabled).map(a=>a.analysis.kind.toUpperCase());
 if(s.noise&&!batchOnly(s))kinds.push('NOISE');
 return kinds;
}
// Use the live revision instead of a second copy of a saved test with the same name.
export function nominalTests(current:ExperimentSetup,presets:ExperimentSetup[],key:string){
 return [current,...presets.filter(s=>s.name!==current.name)].filter(s=>s.designKey===key&&!batchOnly(s));
}

export function planTests(graph:Schematic,tests:ExperimentSetup[]){
 if(!tests.length)throw Error('请选择至少一项标称测试。');
 const key=schematicDesignKey(graph);
 return tests.flatMap((raw,i)=>{
  try{
   const setup=validateExperiment(structuredClone(raw));
   if(setup.designKey!==key)throw Error('测试与当前电路不匹配');
   if(batchOnly(setup))throw Error('请在批次页单独运行');
   const tag=tests.length>1?' · '+setup.name:'';
   const plan=setup.noise&&!setup.analyses.some(a=>a.enabled)
    ?{nominal:nominalGraph(graph,setup),jobs:[]}:experimentJobs(graph,setup);
   const jobs=plan.jobs.map(job=>({id:i+'-'+job.id,graph:job.graph,label:job.label+tag,point:job.point,
    setup,noise:undefined as ExperimentSetup['noise']}));
   if(setup.noise){
    const c=compileNoise(plan.nominal,setup.noise);
    if(c.errors.length)throw Error(c.errors.join('，'));
    jobs.push({id:i+'-noise',graph:c.graph,label:'NOISE · 标称'+tag,point:'标称',setup,noise:c.config});
   }
   return jobs;
  }catch(e){throw Error(raw.name+' · '+(e as Error).message);}
 });
}
