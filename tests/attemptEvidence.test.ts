import test from 'node:test';
import assert from 'node:assert/strict';
import { postSimulation, SimulationRequestError } from '../src/simulationRequest.ts';
import { attemptEvidence } from '../src/attemptEvidence.ts';
import { validateWorkbenchHistory } from '../src/workbenchHistoryModel.ts';
import { schematicExample } from '../src/schematic.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';

test('solver failure retains actual numerics and snapshot across transport and history validation',async()=>{
 const graph=schematicExample('rc');
 const error=await simulateSchematic(graph,'siglab-intentionally-absent-solver.exe',undefined,{reltol:1e-6}).then(()=>assert.fail('expected failure'),e=>e);
 assert.equal(error.stage,'solve');assert.match(error.netlist,/reltol=0.000001/);
 const request=async()=>Response.json({error:'test',netlist:error.netlist,stage:error.stage,log:'failure-only'},{status:400});
 const diagnostic=await postSimulation('/api/schematic',{graph},{request}).catch(e=>e);
 assert.ok(diagnostic instanceof SimulationRequestError);
 const run={id:'failure',point:'1',at:new Date().toISOString(),label:'TRAN',state:'failed',error:'test',log:diagnostic.log,...attemptEvidence(diagnostic,graph)};
 graph.title='other';
 const history={version:1,activeId:'failure',referenceId:null,runs:[run]};
 const saved=validateWorkbenchHistory(JSON.parse(JSON.stringify(history))).runs[0];
 assert.equal(saved.netlist,error.netlist);assert.equal(saved.log,'failure-only');
 assert.notEqual(saved.snapshot?.title,'other');assert.equal(saved.result,undefined);
 assert.throws(()=>validateWorkbenchHistory({...history,runs:[{...run,stage:'bad'}]}));
 assert.equal(attemptEvidence(new Error('transport error'),graph).netlist,undefined);
 assert.equal(validateWorkbenchHistory({...history,runs:[{...run,stage:undefined,snapshot:undefined,netlist:undefined}]}).runs[0].netlist,undefined);
});
