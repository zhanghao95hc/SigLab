import assert from 'node:assert/strict';
import test from 'node:test';
import { exportProjectBackup, importProjectBackup } from '../src/projectBackup.ts';
import { schematicExample } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { defaultExperiment, experimentJobs, nominalGraph } from '../src/workbenchExperiment.ts';
import { flushSweepReports, readSweepReports, saveSweepReport } from '../src/workbenchHistoryStorage.ts';
import { newSweepReport, sweepPointTestbench, sweepReportCsv, validateSweepReports } from '../src/workbenchSweep.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';

test('sweep checkpoints preserve finished, failed and interrupted rows in plan order',()=>{
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);
 setup.sweep.enabled=true;
 setup.outputs=[{...defaultOutput('n2'),label:'=formula',lower:'0.1'}];
 const plan=experimentJobs(graph,setup);
 const report=newSweepReport(plan.nominal,setup,plan.jobs,null,'build','0.15.0');
 report.rows[2]={...report.rows[2],state:'done',runId:'last',metrics:[{
  id:'probe',label:'=formula',expression:'V(n2)',measure:'last',status:'pass',unit:'V',value:0.25,lower:'0.1',upper:'',message:'',
 }]};
 report.rows[0]={...report.rows[0],state:'failed',error:'engine error'};
 const [restored]=validateSweepReports([JSON.parse(JSON.stringify(report))]);
 assert.equal(restored.state,'interrupted');
 assert.deepEqual(restored.rows.map(row=>[row.value,row.state]),[[-40,'failed'],[27,'interrupted'],[85,'done']]);
 assert.match(sweepReportCsv(restored),/"85","tran","done","probe","'=formula"/);
 assert.match(sweepReportCsv(restored),/"engine error"/);
 const changed=structuredClone(report);
 changed.rows[2].metrics[0].lower='2';
 assert.throws(()=>validateSweepReports([changed]),/指标无效/);
 assert.throws(()=>validateSweepReports([{...report,state:'complete'}]),/任务状态/);
});

test('a replay reconstructs an evicted point with the instance value and only its selected analysis',()=>{
 const graph=advancedSchematicExample('sc-integrator'),setup=defaultExperiment(graph);
 setup.variables=[{name:'TailW',value:'80u',targets:['XOTA1.MN5.w']}];
 setup.sweep={...setup.sweep,enabled:true,target:'TailW',values:'25u,80u,150u'};
 setup.analyses.find(entry=>entry.analysis.kind==='op')!.enabled=true;
 const plan=experimentJobs(graph,setup);
 const report=newSweepReport(plan.nominal,setup,plan.jobs,'integration','build','0.15.0');
 const row=report.rows.find(row=>row.jobId==='2-op')!;
 const replay=sweepPointTestbench(report,row);
 assert.equal(row.runId,undefined);
 assert.deepEqual(replay.setup.analyses.filter(a=>a.enabled).map(a=>a.analysis.kind),['op']);
 assert.equal(replay.setup.sweep.enabled,false);
 assert.equal(replay.setup.variables[0].value,row.value.toString());
 const point=nominalGraph(replay.graph,replay.setup).devices.find(d=>d.id==='XOTA1')!;
 assert.equal(point.instanceValues?.['MN5.w'],row.value.toString());
 assert.equal(report.setup.variables[0].value,'80u');
});

test('scan reports retain independent batch IDs and round trip through complete and legacy project backups',async()=>{
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);
 setup.sweep.enabled=true;
 const plan=experimentJobs(graph,setup);
 const make=()=>newSweepReport(plan.nominal,setup,plan.jobs,null,'build','0.15.0');
 const first=make(),second=make();
 await Promise.all([saveSweepReport(first),saveSweepReport(second),saveSweepReport({...first,state:'stopped',rows:first.rows.map(row=>({...row,state:'stopped'}))})]);
 await flushSweepReports(true);
 const reports=await readSweepReports();
 assert.equal(reports.length,2);
 assert.equal(reports.find(report=>report.id===first.id)?.state,'stopped');
 assert.equal(reports.find(report=>report.id===second.id)?.state,'interrupted');
 const storage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 const backup=await exportProjectBackup(storage,true);
 assert.equal(backup.sweepReports?.length,2);
 assert.equal((await exportProjectBackup(storage,false)).sweepReports,undefined);
 await importProjectBackup({...backup,sweepReports:[]},storage);
 assert.equal((await readSweepReports()).length,0);
 await importProjectBackup(backup,storage);
 const {sweepReports,...legacy}=backup;
 await importProjectBackup(legacy,storage);
 assert.deepEqual(await readSweepReports(),sweepReports);
});
