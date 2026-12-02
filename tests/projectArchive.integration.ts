import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { ProjectArchives } from '../server/projectArchive.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { simulationProvenance } from '../server/simulationProvenance.ts';
import { findSpice } from '../server/spice.ts';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { buildId, courseVersion } from '../src/buildInfo.ts';
import type { PvtArtifact } from '../src/pvtMismatch.ts';

async function settled(api:WorkbenchBatches,id:string){
 for(let i=0;i<1000;i++){
  const batch=api.get(id)!;
  if(batch.state!=='running'&&batch.state!=='stopping')return batch;
  await delay(20);
 }
 throw Error('归档测试批次超时');
}

test('streamed project archive preserves appended mismatch samples and rejects truncated uploads before import',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'siglab-project-archive-'));
 const provenance=await simulationProvenance(await findSpice());
 const source=new WorkbenchBatches(path.join(root,'source.sqlite'),new SimulationQueue(2),(g,n)=>simulateSchematic(g,undefined,n),provenance);
 let restoredSolves=0;
 const target=new WorkbenchBatches(path.join(root,'target.sqlite'),new SimulationQueue(2),(g,n)=>{restoredSolves++;return simulateSchematic(g,undefined,n);},provenance);
 const exports=new ProjectArchives(path.join(root,'exports'),source),imports=new ProjectArchives(path.join(root,'imports'),target);
 const server=http.createServer(async(req,res)=>{
  try{
   if(req.url?.startsWith('/download/'))return await exports.download(req.url.slice('/download/'.length),res);
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify(await imports.preview(req)));
  }catch(error){res.statusCode=400;res.end(JSON.stringify({error:(error as Error).message}));}
 });
 try{
  const plan=mismatchPvtExample();plan.benches=plan.benches.slice(1);plan.corners=['TT'];plan.voltages=[1.8];plan.temperatures=[27];plan.sampling!.count=2;
  const id=crypto.randomUUID();source.start({id,kind:'pvt',plan,parallelism:2});await settled(source,id);
  source.appendPvt(id,[{condition:0,through:3}],2);const complete=await settled(source,id);
  assert.equal(complete.kind,'pvt');if(complete.kind!=='pvt')throw Error('expected PVT');
  assert.equal(complete.total,3);assert.equal(complete.failed,0);
  const project={format:'signal-lab-project',version:1,courseVersion,buildId,at:new Date().toISOString(),settings:{notes:{sampling:'保留积分相窗口'}},results:[]};
  const archive=await exports.create(project);assert.equal(archive.batches,1);assert.equal(archive.runs,3);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port;
  const file=await (await fetch(origin+'/download/'+archive.token)).blob();
  const response=await fetch(origin+'/preview',{method:'POST',body:file});assert.equal(response.status,200);
  const preview=await response.json();assert.equal(preview.project.settings.notes.sampling,'保留积分相窗口');
  assert.equal(preview.batches,1);assert.equal(preview.runs,3);assert.equal(target.list(null).length,0);
  const receipt=imports.restore(preview.token);
  assert.deepEqual(receipt.importedIds,[id]);assert.equal(restoredSolves,0);
  assert.deepEqual(imports.restore(preview.token),receipt);
  assert.deepEqual(imports.status(preview.token),{state:'restored',result:receipt});
  const restored=target.get(id)!;assert.equal(restored.kind,'pvt');if(restored.kind!=='pvt')throw Error('expected PVT');
  assert.deepEqual(restored.report,complete.report);
  for(const row of restored.report.rows){
   const actual=target.runs(id,row.runId!)![0] as PvtArtifact;
   const expected=source.runs(id,row.runId!)![0] as PvtArtifact;
   assert.deepEqual(actual,expected);assert.equal(actual.draw!.sample,row.sample);
  }
  target.appendPvt(id,[{condition:0,through:4}],2);const extended=await settled(target,id);
  assert.equal(extended.done,4);assert.equal(restoredSolves,1);
  const corrupt=await fetch(origin+'/preview',{method:'POST',body:file.slice(0,file.size-16)});
  assert.equal(corrupt.status,400);assert.equal(target.get(id)!.total,4);
 }finally{
  server.close();exports.close();imports.close();source.close();target.close();await rm(root,{recursive:true,force:true});
 }
});
