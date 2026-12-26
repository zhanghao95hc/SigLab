import assert from 'node:assert/strict';
import test from 'node:test';
import {
 exportProjectBackup, importProjectBackup, prepareCompleteProjectBackup,
 previewCompleteProjectBackup, restoreCompleteProjectBackup,
} from '../src/projectBackup.ts';
import type { ProjectBackup } from '../src/projectBackup.ts';
import type { ProjectArchivePreview } from '../src/projectArchive.ts';
import { ProjectArchiveRequestError, ProjectArchiveRestoreUncertain } from '../src/projectArchive.ts';
import { simulateCourseValidation } from '../server/courseValidation.ts';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import type { CircuitResult } from '../src/schematic.ts';
import { defaultExperiment, experimentJobs } from '../src/workbenchExperiment.ts';
import { createMontePlan, newMonteReport } from '../src/monteCarlo.ts';
import { defaultMonteCarlo } from '../src/monteCarloConfig.ts';
import { newSweepReport } from '../src/workbenchSweep.ts';
import { readResultArchive } from '../src/resultArchive.ts';
import { readMonteReports } from '../src/monteCarloStorage.ts';
import { readSweepReports, readWorkbenchHistory, replaceSimulationBackup } from '../src/workbenchHistoryStorage.ts';
import { emptyWorkbenchHistory } from '../src/workbenchHistoryModel.ts';

function localStorageFixture() {
 const values=new Map<string,string>();
 return {
  values,
  getItem:(key:string)=>values.get(key)??null,
  setItem:(key:string,value:string)=>{values.set(key,value);},
  removeItem:(key:string)=>{values.delete(key);},
 };
}

function circuitFixture():CircuitResult {
 const compiled=compileSchematic(schematicExample('rc'));
 return {
  at:'2026-12-02T00:00:00.000Z',engine:'ngspice',snapshot:compiled.graph,analysis:compiled.graph.analysis,
  netlist:compiled.netlist,log:'Original solver diagnostic',nodes:compiled.nodes,
  columns:['time_s',...compiled.nodes],rows:[[0,...compiled.nodes.map(()=>0)],[1,...compiled.nodes.map(()=>1)]],
  originalPoints:2,operatingPoint:Object.fromEntries(compiled.nodes.map(node=>[node,0])),mosOperatingPoints:[],
 };
}

async function projectFixture(name:string):Promise<ProjectBackup> {
 const course=await simulateCourseValidation({lesson:'bias',presetId:'pair-balance',paramsMode:'nominal'},async()=>{throw Error('Behavioral fixture must not call SPICE');});
 const result=circuitFixture(),graph=result.snapshot;
 const monteSetup=defaultExperiment(graph);monteSetup.version=2;
 monteSetup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];
 monteSetup.monteCarlo={...defaultMonteCarlo(),enabled:true,count:2,rules:[{id:'resistor',parameter:'variable',target:'Rload',scope:'shared',distribution:'normal',spread:'2'}]};
 const monte=newMonteReport(createMontePlan(graph,monteSetup),name+'-monte',result.at,'fixture-build','0.15.0');
 monte.state='stopped';
 const sweepSetup=defaultExperiment(graph);sweepSetup.sweep.enabled=true;
 const plan=experimentJobs(graph,sweepSetup);
 const sweep=newSweepReport(plan.nominal,sweepSetup,plan.jobs,null,'fixture-build','0.15.0');
 sweep.id=name+'-sweep';sweep.state='stopped';sweep.rows=sweep.rows.map(row=>({...row,state:'stopped'}));
 const run={id:name+'-run',at:result.at,label:name+' TRAN',point:'nominal',state:'done' as const,result};
 return {
  format:'signal-lab-project',version:1,courseVersion:'0.15.0',buildId:'fixture-build',at:result.at,
  settings:{notes:{bias:name+' note'},completed:['bias'],'course-validation-sampling':'sc-integrator'},
  results:[{id:name+'-course',at:result.at,endpoint:'/api/course-validation',payload:course.request,result:course as unknown as Record<string,unknown>}],
  workbench:{version:1,runs:[run],activeId:run.id,referenceId:run.id},monteCarlo:[monte],sweepReports:[sweep],
 };
}

async function resetStores() {
 assert.equal(typeof indexedDB,'undefined','This suite uses Node fallback stores');
 await replaceSimulationBackup([],emptyWorkbenchHistory(),[],[]);
}

function mockFetch(handler:(url:string,init:RequestInit)=>Promise<Response>|Response):typeof fetch {
 return ((input:RequestInfo|URL,init?:RequestInit)=>handler(String(input),init??{})) as typeof fetch;
}

test('complete backup prepare sends browser stores and preview uploads the archive as binary',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('source'),storage);
 let project:ProjectBackup|undefined;
 const archive=new Blob(['compressed project archive'],{type:'application/gzip'});
 const calls:string[]=[];
 const request=mockFetch(async(url,init)=>{
  calls.push(url);assert.equal(init.method,'POST');assert.ok(init.signal);
  if(url==='/api/project-archive'){
   assert.equal((init.headers as Record<string,string>)['Content-Type'],'application/json');
   project=JSON.parse(String(init.body));
   assert.equal(project!.results[0].id,'source-course');
   assert.equal(project!.workbench!.runs[0].id,'source-run');
   assert.equal(project!.monteCarlo![0].id,'source-monte');
   assert.equal(project!.sweepReports![0].id,'source-sweep');
   return Response.json({token:'prepared-token',batches:2,runs:6,bytes:1234});
  }
  assert.equal(url,'/api/project-archive/preview');
  assert.equal((init.headers as Record<string,string>)['Content-Type'],'application/octet-stream');
  assert.equal(init.body,archive);
  return Response.json({token:'preview-token',project,batches:2,runs:6});
 });
 assert.deepEqual(await prepareCompleteProjectBackup(storage,request),{token:'prepared-token',batches:2,runs:6,bytes:1234});
 const preview=await previewCompleteProjectBackup(archive,request);
 assert.equal(preview.token,'preview-token');assert.equal(preview.batches,2);
 assert.deepEqual(preview.project,project);
 assert.deepEqual(calls,['/api/project-archive','/api/project-archive/preview']);
});

test('server restore failure rolls back settings and all four browser simulation stores',async()=>{
 await resetStores();
 const storage=localStorageFixture();storage.setItem('unrelated-key','keep');
 await importProjectBackup(await projectFixture('original'),storage);
 const before=await exportProjectBackup(storage,true),settingsBefore=new Map(storage.values);
 const incoming=await projectFixture('incoming');
 incoming.settings={notes:{bias:'replacement note'},completed:['sram'],'wave-tracks-v1':[{name:'layout',analysis:'tran',range:[0,1],layout:{mode:'auto',hidden:[],axes:{},moves:{},solo:''}}]};
 const preview:ProjectArchivePreview={token:'restore-token',project:incoming,batches:2,runs:5};
 const request=mockFetch(async(url,init)=>{
  assert.equal(url,'/api/project-archive/restore');assert.deepEqual(JSON.parse(String(init.body)),{token:'restore-token'});
  assert.equal(JSON.parse(storage.getItem('signal-lab:notes')!).bias,'replacement note');
  assert.equal((await readResultArchive())[0].id,'incoming-course');
  assert.equal((await readWorkbenchHistory()).runs[0].id,'incoming-run');
  assert.equal((await readMonteReports())[0].id,'incoming-monte');
  assert.equal((await readSweepReports())[0].id,'incoming-sweep');
  return Response.json({error:'Archive validation failed before commit'},{status:409});
 });
 await assert.rejects(()=>restoreCompleteProjectBackup(preview,storage,request),/Archive validation failed before commit/);
 assert.deepEqual(storage.values,settingsBefore);
 const after=await exportProjectBackup(storage,true);
 assert.deepEqual(after.settings,before.settings);assert.deepEqual(after.results,before.results);
 assert.deepEqual(after.workbench,before.workbench);assert.deepEqual(after.monteCarlo,before.monteCarlo);
 assert.deepEqual(after.sweepReports,before.sweepReports);
});

test('legacy project JSON still restores through the original importer',async()=>{
 await resetStores();
 const storage=localStorageFixture(),project=await projectFixture('legacy');
 delete project.results[0].provenance;delete project.results[0].result.provenance;
 const legacy={format:project.format,version:project.version,courseVersion:'0.10.0',buildId:'legacy-build',at:project.at,settings:project.settings,results:project.results};
 const restored=await importProjectBackup(JSON.parse(JSON.stringify(legacy)),storage);
 assert.equal(restored.buildId,'legacy-build');assert.equal(restored.workbench,undefined);
 assert.deepEqual(await readResultArchive(),legacy.results);
 assert.deepEqual(JSON.parse(storage.getItem('signal-lab:notes')!),{bias:'legacy note'});
});

test('archive HTTP errors reach callers and a malformed preview never changes local data',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('safe'),storage);
 const before=await exportProjectBackup(storage,true);
 const unavailable=mockFetch(()=>Response.json({error:'Local archive service is unavailable'},{status:503}));
 await assert.rejects(()=>prepareCompleteProjectBackup(storage,unavailable),/Local archive service is unavailable/);
 await assert.rejects(()=>previewCompleteProjectBackup(new Blob(['archive']),unavailable),/Local archive service is unavailable/);
 const malformed=mockFetch(()=>Response.json({token:'bad',project:{...before,settings:{unknown:'invalid'}},batches:1,runs:1}));
 await assert.rejects(()=>previewCompleteProjectBackup(new Blob(['archive']),malformed),/未知项目设置/);
 const after=await exportProjectBackup(storage,true);
 assert.deepEqual(after.settings,before.settings);assert.deepEqual(after.results,before.results);
});

test('repeating a successful restore is idempotent and never creates a new sampling request',async()=>{
 await resetStores();
 const storage=localStorageFixture(),project=await projectFixture('repeat');
 const preview:ProjectArchivePreview={token:'repeat-token',project,batches:1,runs:4};
 const imported=new Set<string>(),routes:string[]=[];
 const request=mockFetch((url,init)=>{
  assert.equal(url,'/api/project-archive/restore');assert.deepEqual(JSON.parse(String(init.body)),{token:'repeat-token'});
  routes.push(url);
  if(imported.has('pvt-batch'))return Response.json({importedIds:[],existingIds:['pvt-batch']});
  imported.add('pvt-batch');
  return Response.json({importedIds:['pvt-batch'],existingIds:[]});
 });
 assert.deepEqual(await restoreCompleteProjectBackup(preview,storage,request),{importedIds:['pvt-batch'],existingIds:[]});
 const first=await exportProjectBackup(storage,true);
 assert.deepEqual(await restoreCompleteProjectBackup(preview,storage,request),{importedIds:[],existingIds:['pvt-batch']});
 const second=await exportProjectBackup(storage,true);
 assert.deepEqual(routes,['/api/project-archive/restore','/api/project-archive/restore']);assert.equal(imported.size,1);
 assert.deepEqual(second.results,first.results);assert.deepEqual(second.workbench,first.workbench);
 assert.deepEqual(second.monteCarlo,first.monteCarlo);assert.deepEqual(second.sweepReports,first.sweepReports);
});

test('a committed restore with a lost response retries the same token and receives its receipt',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('before-loss'),storage);
 const incoming=await projectFixture('after-loss');
 const preview:ProjectArchivePreview={token:'committed-token',project:incoming,batches:1,runs:4};
 const receipt={importedIds:['original-pvt-batch'],existingIds:[]};
 const routes:string[]=[];let commits=0;
 const request=mockFetch((url,init)=>{
  routes.push(url);assert.equal(url,'/api/project-archive/restore');
  assert.deepEqual(JSON.parse(String(init.body)),{token:'committed-token'});
  if(commits===0){commits++;throw new TypeError('Response was lost after commit');}
  return Response.json(receipt);
 });
 assert.deepEqual(await restoreCompleteProjectBackup(preview,storage,request),receipt);
 assert.equal(commits,1);assert.deepEqual(routes,['/api/project-archive/restore','/api/project-archive/restore']);
 assert.equal((await readResultArchive())[0].id,'after-loss-course');
 assert.equal((await readWorkbenchHistory()).runs[0].id,'after-loss-run');
 assert.equal((await readMonteReports())[0].id,'after-loss-monte');
 assert.equal((await readSweepReports())[0].id,'after-loss-sweep');
});

test('two uncertain restore responses recover a committed receipt from status',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('before-status'),storage);
 const preview:ProjectArchivePreview={token:'status-token',project:await projectFixture('after-status'),batches:1,runs:4};
 const receipt={importedIds:['status-pvt-batch'],existingIds:[]};
 const routes:string[]=[];
 const request=mockFetch((url,init)=>{
  routes.push(url);assert.deepEqual(JSON.parse(String(init.body)),{token:'status-token'});
  if(routes.length===1)return new Response('truncated JSON',{status:200});
  if(routes.length===2)throw new TypeError('Repeated response was lost');
  assert.equal(url,'/api/project-archive/status');
  return Response.json({state:'restored',result:receipt});
 });
 assert.deepEqual(await restoreCompleteProjectBackup(preview,storage,request),receipt);
 assert.deepEqual(routes,['/api/project-archive/restore','/api/project-archive/restore','/api/project-archive/status']);
 assert.equal(JSON.parse(storage.getItem('signal-lab:notes')!).bias,'after-status note');
 assert.equal((await readResultArchive())[0].id,'after-status-course');
 assert.equal((await readWorkbenchHistory()).runs[0].id,'after-status-run');
});

test('an unreachable service keeps restored browser data and supports retrying the same archive later',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('before-outage'),storage);
 const preview:ProjectArchivePreview={token:'outage-token',project:await projectFixture('after-outage'),batches:1,runs:4};
 const routes:string[]=[];
 const offline=mockFetch((url,init)=>{
  routes.push(url);assert.deepEqual(JSON.parse(String(init.body)),{token:'outage-token'});
  throw new TypeError('Local service connection refused');
 });
 await assert.rejects(()=>restoreCompleteProjectBackup(preview,storage,offline),error=>error instanceof ProjectArchiveRestoreUncertain);
 assert.deepEqual(routes,['/api/project-archive/restore','/api/project-archive/restore','/api/project-archive/status']);
 assert.equal(JSON.parse(storage.getItem('signal-lab:notes')!).bias,'after-outage note');
 assert.equal((await readResultArchive())[0].id,'after-outage-course');
 assert.equal((await readWorkbenchHistory()).runs[0].id,'after-outage-run');
 assert.equal((await readMonteReports())[0].id,'after-outage-monte');
 assert.equal((await readSweepReports())[0].id,'after-outage-sweep');
 const connected=mockFetch((url,init)=>{
  assert.equal(url,'/api/project-archive/restore');assert.deepEqual(JSON.parse(String(init.body)),{token:'outage-token'});
  return Response.json({importedIds:[],existingIds:['outage-pvt-batch']});
 });
 assert.deepEqual(await restoreCompleteProjectBackup(preview,storage,connected),{importedIds:[],existingIds:['outage-pvt-batch']});
 assert.equal((await readResultArchive())[0].id,'after-outage-course');
});

test('ready status confirms no server commit and restores the previous browser records',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('before-ready'),storage);
 const previous=await exportProjectBackup(storage,true);
 const preview:ProjectArchivePreview={token:'ready-token',project:await projectFixture('after-ready'),batches:1,runs:4};
 const routes:string[]=[];
 const request=mockFetch((url,init)=>{
  routes.push(url);assert.deepEqual(JSON.parse(String(init.body)),{token:'ready-token'});
  if(url==='/api/project-archive/restore')throw new TypeError('Transport failed before submission');
  assert.equal(url,'/api/project-archive/status');return Response.json({state:'ready'});
 });
 await assert.rejects(()=>restoreCompleteProjectBackup(preview,storage,request),error=>error instanceof ProjectArchiveRequestError&&error.uncertain);
 const restored=await exportProjectBackup(storage,true);
 assert.deepEqual(restored.settings,previous.settings);assert.deepEqual(restored.results,previous.results);
 assert.deepEqual(restored.workbench,previous.workbench);assert.deepEqual(restored.monteCarlo,previous.monteCarlo);
 assert.deepEqual(restored.sweepReports,previous.sweepReports);
 assert.deepEqual(routes,['/api/project-archive/restore','/api/project-archive/restore','/api/project-archive/status']);
});

test('explicit HTTP restore rejection rolls back browser records without transport retries',async()=>{
 await resetStores();
 const storage=localStorageFixture();await importProjectBackup(await projectFixture('before-rejected'),storage);
 const previous=await exportProjectBackup(storage,true);
 const preview:ProjectArchivePreview={token:'rejected-token',project:await projectFixture('after-rejected'),batches:1,runs:4};
 const rejections=[Response.json({error:'Archive service rejected restore'},{status:503}),new Response('Service unavailable',{status:503})];
 for(const response of rejections){
  let requests=0;
  const request=mockFetch(()=>{requests++;return response;});
  await assert.rejects(()=>restoreCompleteProjectBackup(preview,storage,request),error=>error instanceof ProjectArchiveRequestError&&!error.uncertain);
  assert.equal(requests,1);
  const restored=await exportProjectBackup(storage,true);
  assert.deepEqual(restored.settings,previous.settings);assert.deepEqual(restored.results,previous.results);
  assert.deepEqual(restored.workbench,previous.workbench);
 }
});
