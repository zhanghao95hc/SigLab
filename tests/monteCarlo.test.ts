import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, schematicExample, validateSchematic } from '../src/schematic.ts';
import type { CircuitResult } from '../src/schematic.ts';
import { defaultExperiment, validateExperiment, withExperimentOutputs } from '../src/workbenchExperiment.ts';
import { foldedWorkbenchExample, foldedWorkbenchSetup } from '../src/foldedWorkbench.ts';
import { createMontePlan, empiricalCdf, histogram, monteCsv, monteGraph, monteMetric, monteUnit, monteValues, monteYield, newMonteReport, sampleVerdict, summaryStatistics, validateMonteReport, wilsonInterval } from '../src/monteCarlo.ts';
import { defaultMonteCarlo, validateMonteCarlo } from '../src/monteCarloConfig.ts';
import { computeOutput, defaultOutput, measureWave } from '../src/workbenchWaveforms.ts';
import { monteSampleTestbench, runMonteBatch } from '../src/monteCarloRunner.ts';
import { flushMonteReports, readMonteReports, saveMonteReport } from '../src/monteCarloStorage.ts';
import { exportProjectBackup, importProjectBackup } from '../src/projectBackup.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';

function folded(){const g=foldedWorkbenchExample(true),s=foldedWorkbenchSetup(g,true);return createMontePlan(g,s);}
function rc(){const g=schematicExample('rc'),s=defaultExperiment(g);s.version=2;s.variables=[{name:'Rload',value:'1k',targets:['R1.value']}];s.outputs=[{...defaultOutput('n2'),lower:'0',upper:'2'}];s.monteCarlo={...defaultMonteCarlo(),enabled:true,count:10,rules:[{id:'R',target:'Rload',parameter:'variable',distribution:'normal',scope:'shared',spread:'10'}]};return createMontePlan(g,s);}
function fakeResult(g:ReturnType<typeof schematicExample>):CircuitResult{const c=compileSchematic(g);return{at:new Date().toISOString(),engine:'ngspice',analysis:g.analysis,snapshot:g,netlist:c.netlist,log:'solver fixture',nodes:c.nodes,columns:['x',...c.nodes],rows:[Array(c.nodes.length+1).fill(1)],originalPoints:1,operatingPoint:Object.fromEntries(c.nodes.map(n=>[n,1])),mosOperatingPoints:[]};}

test('a windowed Monte Carlo output uses TRAN even when OP is also enabled',()=>{
 const {graph,setup:base}=rc();
 const spec={...base.outputs[0],measure:'rms' as const,window:{mode:'range' as const,start:'.25',stop:'.75'}};
 const setup=withExperimentOutputs(base,[spec]);
 setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;
 const criterion=createMontePlan(graph,setup).criteria[0];
 assert.equal(criterion.analysis,'tran');
 const r=fakeResult(graph); r.rows=[[0,1,1],[1,1,1]];
 const metric=monteMetric(r,criterion);
 assert.equal(metric.value,1);assert.match(metric.message,/测量窗口/);
 setup.monteCarlo!.assignments=[{outputId:spec.id,analysis:'op'}];
 assert.throws(()=>createMontePlan(graph,setup),/需要 TRAN/);
});

test('statistical flattening keeps user MOS names distinct from generated internal aliases',()=>{
 const g=advancedSchematicExample('sc-integrator'),first=compileSchematic(g).mosDevices[0];g.version=4;g.mosOverrides={[first.path]:{vto:.45}};const alias=compileSchematic(g).mosDevices[0].spiceName,extra=structuredClone(first.device);extra.id=alias.slice(2).toUpperCase();g.devices.push(extra);for(const pin of ['d','g','s','b'])g.labels!.push({id:'collision_'+pin,name:'0',anchor:{device:extra.id,pin},dx:0,dy:0});const c=compileSchematic(g);assert.deepEqual(c.errors,[]);assert.equal(new Set(c.mosDevices.map(m=>m.spiceName)).size,c.mosDevices.length);assert.equal(c.mosDevices.find(m=>m.path===extra.id)!.spiceName,alias);
});

test('keyed sampling is reproducible independent of count, rule order and failed samples',()=>{
 const a=folded(),before=JSON.stringify(a.graph),values=monteValues(a,3);assert.deepEqual(values,monteValues(a,3));a.setup.monteCarlo!.count=100;assert.deepEqual(values,monteValues(a,3));a.rules.reverse();assert.deepEqual(values,monteValues(a,3));assert.equal(JSON.stringify(a.graph),before);assert.notDeepEqual(values,monteValues(a,4));a.setup.monteCarlo!.seed++;assert.notDeepEqual(values,monteValues(a,3));
});
test('shared and local MOS changes have explicitly different correlation',()=>{
 const g=foldedWorkbenchExample(true),s=foldedWorkbenchSetup(g,true);s.monteCarlo!.rules=[{id:'pair',parameter:'vto',target:'@NMOS',scope:'shared',distribution:'normal',spread:'3m'}];const shared=createMontePlan(g,s),v=monteValues(shared,1);assert.equal(new Set(v).size,1);s.monteCarlo!.rules[0].scope='local';const local=createMontePlan(g,s);assert.equal(new Set(monteValues(local,1)).size,local.parameters.length);
});
test('deterministic normal and uniform distributions have expected moments and support',()=>{
 const normal=summaryStatistics(Array.from({length:30000},(_,i)=>monteUnit(7,i,'r','x','normal')))!;assert.ok(Math.abs(normal.mean)<.025&&Math.abs(normal.std!-1)<.025);const uniform=Array.from({length:30000},(_,i)=>monteUnit(7,i,'r','x','uniform')),u=summaryStatistics(uniform)!;assert.ok(uniform.every(v=>v>-1&&v<1));assert.ok(Math.abs(u.mean)<.025&&Math.abs(u.std!-Math.sqrt(1/3))<.025);
});
test('variable samples and MOS overrides preserve units, source snapshots and replay values',()=>{
 const p=rc(),v=monteValues(p,1),g=monteGraph(p.graph,p.setup,p.parameters,v);assert.equal(Number(g.devices.find(d=>d.id==='R1')!.values.value),v[0]);assert.equal(p.graph.devices.find(d=>d.id==='R1')!.values.value,'1000');const f=folded(),values=monteValues(f,1),fg=monteGraph(f.graph,f.setup,f.parameters,values);assert.equal(fg.version,4);assert.equal(fg.mosOverrides!.M1.vto,values[0]);const report=newMonteReport(f,'r',new Date().toISOString(),'build','test');report.samples[0].values=values;const single=monteSampleTestbench(report,report.samples[0],'dc');assert.equal(single.setup.monteCarlo!.enabled,false);assert.equal(single.graph.mosOverrides!.M1.vto,values[0]);assert.deepEqual(compileSchematic(single.graph).errors,[]);
});
test('random stimulus variables distinguish frequency, time, phase and mixed bindings',()=>{
 const p=rc();for(const[field,unit]of [['frequency','Hz'],['delay','s'],['phase','°'],['dc','V']]){const s=structuredClone(p.setup);s.variables[0]={name:'Rload',value:'1',targets:['V1.'+field]};assert.equal(createMontePlan(p.graph,s).parameters[0].unit,unit);}const mixed=structuredClone(p.setup);mixed.variables[0].targets.push('V1.frequency');assert.equal(createMontePlan(p.graph,mixed).parameters[0].unit,'SI');
});
test('unsafe overrides, incompatible versions, discrete variables and ambiguous setup fail preflight',()=>{
 const p=rc(),s=structuredClone(p.setup);s.variables[0].targets=['R1.missing'];assert.throws(()=>createMontePlan(p.graph,s));s.variables=p.setup.variables;s.sweep.enabled=true;assert.throws(()=>createMontePlan(p.graph,s),/互斥/);assert.throws(()=>validateExperiment({...p.setup,version:1}),/格式 2/);assert.throws(()=>validateSchematic({...folded().graph,mosOverrides:{M1:{vto:.5}}}),/4/);assert.throws(()=>validateSchematic({...folded().graph,version:4,mosOverrides:{M1:{text:'quit'}}}));assert.throws(()=>validateSchematic({...folded().graph,version:4,mosOverrides:{missing:{vto:.5}}}));
 const g=schematicExample('mos'),m=defaultExperiment(g);m.version=2;m.variables=[{name:'f',value:'2',targets:['MN1.nf']}];m.monteCarlo={...p.setup.monteCarlo!,rules:[{id:'f',target:'f',parameter:'variable',distribution:'normal',scope:'shared',spread:'2'}]};assert.throws(()=>createMontePlan(g,m),/整数/);assert.throws(()=>validateMonteCarlo({...defaultMonteCarlo(),seed:-1}));assert.throws(()=>validateMonteCarlo({...defaultMonteCarlo(),count:1001}));
});
test('zero crossing interpolates sign and refuses absent, multiple and plateau solutions',()=>{
 const wave=(ys:number[])=>ys.map((y,i)=>({x:i-1,y}));assert.ok(Math.abs(measureWave(wave([-2,1,4]),'zero','dc','V').value!+1/3)<1e-15);for(const ys of [[1,2,3],[-1,1,-1],[0,0,1]])assert.equal(measureWave(wave(ys),'zero','dc','V').value,null);assert.equal(measureWave(wave([-1,0,1]),'zero','ac','V').value,null);assert.equal(measureWave(wave([-1,0,1]),'zero','dc','V').value,0);
});
test('differential AC references and OP MOS metrics use actual solver channels',()=>{
 const r=fakeResult(schematicExample('rc'));r.analysis.kind='ac';r.nodes=['OUTP','OUTN','VIP','VIN'];r.rows=[[1,2,0,-2,0,.5,0,-.5,0]];const gain=computeOutput(r,{...defaultOutput('OUTP'),kind:'gain',negative:'OUTN',reference:'VIP,VIN',display:'mag'});assert.equal(gain.value,4);const g=folded().graph;r.mosOperatingPoints=[{path:'M1',spiceName:'M_M1',device:g.devices.find(d=>d.id==='M1')!,values:{id:1e-5,gm:1e-4,gds:1e-6,gmbs:0,von:.45,vdsat:.2,vgs:.7,vds:1,vbs:0}}];const gm=computeOutput(r,{...defaultOutput('M1'),kind:'mos',reference:'gm',lower:'50u',upper:'200u'});assert.equal(gm.value,1e-4);assert.equal(gm.status,'pass');assert.equal(gm.metricUnit,'S');
});
test('statistics use sample deviation, interpolated quantiles and preserve constant data',()=>{
 const s=summaryStatistics([1,2,3,4,5])!;assert.equal(s.mean,3);assert.equal(s.std,Math.sqrt(2.5));assert.equal(s.median,3);assert.equal(s.p05,1.2);assert.equal(summaryStatistics([2])!.std,null);assert.equal(summaryStatistics([]),null);assert.equal(histogram([4,4,4]).reduce((n,b)=>n+b.count,0),3);assert.deepEqual(empiricalCdf([3,1,2]),[{x:1,p:1/3},{x:2,p:2/3},{x:3,p:1}]);
});
test('conservative observed yield includes missing and failed cases and reports Wilson uncertainty',()=>{
 const p=rc(),r=newMonteReport(p,'yield',new Date().toISOString(),'build','test');r.samples[0]={index:1,state:'done',values:[1000],metrics:[{value:1,unit:'V',status:'pass',message:''}],jobs:[{analysis:'tran',state:'done'}]};r.samples[1]={index:2,state:'invalid',values:[-10],metrics:[],jobs:[]};r.samples[2]={index:3,state:'failed',values:[900],metrics:[],jobs:[]};const y=monteYield(r);assert.equal(y.rate,1/3);assert.equal(y.unknown,2);assert.equal(y.attempted,3);assert.equal(sampleVerdict(r.samples[3],r.criteria),'pending');assert.ok(wilsonInterval(10,10)![0]<.8);assert.ok(wilsonInterval(0,10)![1]>.2);assert.equal(wilsonInterval(0,0),null);r.criteria[0].spec.lower='';r.criteria[0].spec.upper='';assert.equal(monteYield(r).rate,null);
});
test('batch holds a draw across analyses, stops between samples and preserves failed logs',async()=>{
 const p=rc();p.setup.monteCarlo!.count=4;p.analyses.push({...p.analyses[0],kind:'op'});p.setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;p.setup.monteCarlo!.assignments=[{outputId:'probe',analysis:'tran'}];const seen:number[]=[];let stop=false;const r=await runMonteBatch(p,newMonteReport(p,'batch',new Date().toISOString(),'build','test'),{solve:async g=>{seen.push(Number(g.devices.find(d=>d.id==='R1')!.values.value));stop=true;return fakeResult(g);},stopped:()=>stop,onProgress:()=>{}});assert.equal(seen.length,2);assert.equal(seen[0],seen[1]);assert.equal(r.samples[0].state,'done');assert.equal(r.samples[1].state,'planned');assert.equal(r.state,'stopped');assert.doesNotThrow(()=>validateMonteReport(r));
 const f=await runMonteBatch(p,newMonteReport(p,'failure',new Date().toISOString(),'build','test'),{solve:async()=>{throw Object.assign(Error('failed'),{log:'real diagnostic'});},stopped:()=>false,onProgress:()=>{}});assert.ok(f.samples.every(s=>s.state==='failed'));assert.equal(f.samples[0].jobs[0].log,'real diagnostic');assert.equal(monteYield(f).unknown,4);
});
test('out of range draws remain invalid instead of being clipped or silently resampled',async()=>{
 const p=rc();p.setup.monteCarlo!.count=20;p.rules[0].spread=100;const expected=p.parameters[0].nominal*(1+monteUnit(7,1,'R','shared','normal'));assert.ok(Math.abs(monteValues(p,1)[0]-expected)<1e-10);let calls=0;const r=await runMonteBatch(p,newMonteReport(p,'invalid',new Date().toISOString(),'build','test'),{solve:async g=>{calls++;return fakeResult(g);},stopped:()=>false,onProgress:()=>{}});assert.ok(r.samples.some(s=>s.state==='invalid'));assert.ok(calls<20);assert.equal(monteYield(r).attempted,20);
});
test('parallel samples finish their existing analyses on stop and keep fixed draws and indexed results',async()=>{
 const {graph,setup}=rc();
 setup.monteCarlo!.count=5;
 setup.monteCarlo!.assignments=[{outputId:'probe',analysis:'tran'}];
 setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;
 const plan=createMontePlan(graph,setup);
 const initial=newMonteReport(plan,'parallel',new Date().toISOString(),'build','test');
 const draws=initial.samples.map(s=>monteValues(plan,s.index)[0]);
 const seen:{value:number;kind:string}[]=[];
 const releases=new Map<number,()=>void>();
 let ready!:()=>void, stopped=false;
 const started=new Promise<void>(resolve=>{ready=resolve;});
 const batch=runMonteBatch(plan,initial,{
  parallelism:2,stopped:()=>stopped,onProgress:()=>{},
  solve:async graph=>{
   const value=Number(graph.devices.find(d=>d.id==='R1')!.values.value);
   seen.push({value,kind:graph.analysis.kind});
   if(graph.analysis.kind==='op')await new Promise<void>(resolve=>{
    releases.set(value,resolve);
    if(releases.size===2)ready();
   });
   return fakeResult(graph);
  },
 });
 await started;
 assert.deepEqual(seen.map(s=>s.value),draws.slice(0,2));
 stopped=true;
 releases.get(draws[1])!();
 releases.get(draws[0])!();
 const report=await batch;
 assert.deepEqual(seen.map(s=>s.value),[draws[0],draws[1],draws[1],draws[0]]);
 assert.deepEqual(report.samples.map(s=>s.state),['done','done','planned','planned','planned']);
 assert.deepEqual(report.samples.slice(0,2).map(s=>s.jobs.map(job=>job.analysis)),[['op','tran'],['op','tran']]);
 assert.equal(report.state,'stopped');
 assert.doesNotThrow(()=>validateMonteReport(report));
});
test('reports survive persistence and full project backup without losing attempted samples',async()=>{
 const p=rc(),r=newMonteReport(p,'storage',new Date().toISOString(),'build','test');await saveMonteReport(r);await flushMonteReports(true);assert.equal((await readMonteReports())[0].state,'interrupted');const data=new Map<string,string>(),storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}},backup=await exportProjectBackup(storage,true);assert.ok(backup.monteCarlo?.length);await importProjectBackup(JSON.parse(JSON.stringify(backup)),storage);assert.equal((await readMonteReports())[0].id,'storage');assert.throws(()=>validateMonteReport({...r,algorithm:'other'}));assert.throws(()=>validateMonteReport({...r,samples:[]}));const evil=structuredClone(r);evil.parameters[0].label='=CMD';assert.throws(()=>validateMonteReport(evil));r.criteria[0].spec.label='=CMD';assert.ok(monteCsv(r).includes("'=CMD"));
});
