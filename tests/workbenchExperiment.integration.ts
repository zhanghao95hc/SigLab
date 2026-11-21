import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import { defaultExperiment, experimentJobs } from '../src/workbenchExperiment.ts';
import { computeOutput, defaultOutput } from '../src/workbenchWaveforms.ts';

test('real RC supply current obeys KCL in TRAN and has physical delivering sign',async()=>{
 const graph=schematicExample('rc'),r=await simulateSchematic(graph),c=compileSchematic(graph),vin=r.nodes.indexOf(c.pinNodes['V1:p'])+1,vout=r.nodes.indexOf(c.pinNodes['C1:p'])+1;assert.ok(r.branchCurrents);assert.deepEqual(r.branchCurrents.sources,['V1']);assert.equal(r.branchCurrents.rows.length,r.rows.length);const i=r.rows.findIndex(row=>row[0]>5.1e-6);assert.ok(r.branchCurrents.rows[i][1]<0);for(let j=0;j<r.rows.length;j+=17)assert.ok(Math.abs(r.branchCurrents.rows[j][1]+(r.rows[j][vin]-r.rows[j][vout])/10000)<1e-10);
});
test('actual AC complex current and voltage ratio recover RC -3dB bandwidth',async()=>{
 const graph=schematicExample('rc');graph.analysis={...graph.analysis,kind:'ac',start:'1',stop:'10meg',points:'120'};const r=await simulateSchematic(graph),c=compileSchematic(graph),out=c.pinNodes['C1:p'],input=c.pinNodes['V1:p'];const o={...defaultOutput(out),kind:'gain' as const,reference:input,display:'db' as const,measure:'bandwidth' as const,lower:'15k',upper:'17k'};const measured=computeOutput(r,o);assert.equal(measured.status,'pass');assert.ok(Math.abs(measured.value!-1/(2*Math.PI*1e4*1e-9))<100);const current=computeOutput(r,{...defaultOutput('V1'),kind:'current',display:'phase'});assert.ok(current.points.every(p=>p.y!==null));assert.ok(r.branchCurrents!.rows.every(row=>row.length===3));
});
test('three real resistance scan points change cutoff by expected inverse ratio',async()=>{
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];setup.analyses.forEach(a=>a.enabled=a.analysis.kind==='ac');const ac=setup.analyses.find(a=>a.analysis.kind==='ac')!;ac.analysis={...ac.analysis,start:'1',stop:'10meg',points:'80'};setup.sweep={...setup.sweep,enabled:true,target:'Rload',values:'1k,10k,100k'};const {jobs}=experimentJobs(graph,setup),bandwidths=[];for(const job of jobs){const r=await simulateSchematic(job.graph),c=compileSchematic(job.graph);const output=computeOutput(r,{...defaultOutput(c.pinNodes['C1:p']),kind:'gain',reference:c.pinNodes['V1:p'],display:'db',measure:'bandwidth'});bandwidths.push(output.value!);}assert.ok(Math.abs(bandwidths[0]/bandwidths[1]-10)<.02);assert.ok(Math.abs(bandwidths[1]/bandwidths[2]-10)<.02);assert.equal(graph.devices.find(d=>d.id==='R1')!.values.value,'10k');
});
test('temperature points are actually passed into ngspice and affect MOS gm',async()=>{
 const graph=schematicExample('mos'),setup=defaultExperiment(graph);setup.analyses.forEach(a=>a.enabled=a.analysis.kind==='op');setup.sweep={...setup.sweep,enabled:true,target:'temperature',values:'-40,27,85'};const {jobs}=experimentJobs(graph,setup),gm=[];for(const job of jobs){const r=await simulateSchematic(job.graph);assert.ok(r.netlist.includes('.temp '+job.graph.temperatureC));assert.match(r.log,new RegExp('TEMP = '+job.graph.temperatureC));gm.push(r.mosOperatingPoints[0].values.gm);}assert.equal(new Set(gm.map(v=>v.toPrecision(7))).size,3);
});
