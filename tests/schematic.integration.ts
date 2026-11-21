import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import { advancedSchematicExample, measureScIntegrator, scIntegratorWorkbenchSetup } from '../src/schematicExamples.ts';
import { computeOutput, sampleAt } from '../src/workbenchWaveforms.ts';
test('graphical RC TRAN is computed by ngspice and follows the exponential', async () => {
 const g=schematicExample('rc'), c=compileSchematic(g), r=await simulateSchematic(g);
 const i=r.nodes.indexOf(c.pinNodes['C1:p'])+1;
 const sample=r.rows.reduce((a,b)=>Math.abs(a[0]-15.01e-6)<Math.abs(b[0]-15.01e-6)?a:b);
 assert.ok(Math.abs(sample[i]-(1-Math.exp(-1)))<.006); assert.ok(r.rows.at(-1)![0]>=50e-6*.999);
 assert.ok(r.log.includes('stdout')); assert.equal(r.snapshot.devices.length,4);
});
test('same-name labels drive actual named SPICE nodes without a long connecting wire', async () => {
 const g=schematicExample('rc');g.wires.shift();g.labels=[{id:'a',name:'VIN',anchor:{device:'V1',pin:'p'},dx:12,dy:-16},{id:'b',name:'vin',anchor:{device:'R1',pin:'n'},dx:12,dy:-16},{id:'out',name:'OUT',anchor:{device:'C1',pin:'p'},dx:12,dy:-16}];
 const r=await simulateSchematic(g),i=r.nodes.indexOf('OUT')+1;assert.ok(r.rows.at(-1)![i]>.98);assert.ok(r.columns.includes('VIN_V'));
});
test('five MOS OTA produces differential gain and rolls off with capacitive loading', async () => {
 const r=await simulateSchematic(advancedSchematicExample('ota5')),i=r.nodes.indexOf('OUT')*2+1;
 const gain=(row:number[])=>20*Math.log10(Math.hypot(row[i],row[i+1]));assert.ok(gain(r.rows[0])>40&&gain(r.rows[0])<50);assert.ok(gain(r.rows.at(-1)!)<gain(r.rows[0])-20);
 assert.ok(r.operatingPoint.TAIL>.1&&r.operatingPoint.OUT>1&&r.operatingPoint.OUT<1.6);
});
test('current mirror copies reference near the design supply with finite drain-voltage error', async () => {
 const r=await simulateSchematic(advancedSchematicExample('mirror')),last=r.rows.at(-1)!,v=last[r.nodes.indexOf('OUT')+1],current=(1.8-v)/20000;
 assert.ok(current>19e-6&&current<22e-6);assert.equal(r.rows.length,161);
});
test('SC integrator transfers charge in phi2, clocks never overlap, and step scales with capacitance', async () => {
 const g=advancedSchematicExample('sc-integrator'),r=await simulateSchematic(g),samples=measureScIntegrator(r),a=r.nodes.indexOf('PHI1')+1,b=r.nodes.indexOf('PHI2')+1;
 assert.ok(r.rows.every(row=>!(row[a]>.9&&row[b]>.9)));assert.equal(samples.length,8);
 for(const s of samples.slice(1)){assert.ok(s.delta!<-.004&&s.delta!>-.0053);assert.ok(Math.abs(s.ideal+.005)<1e-8);}
 const [residual,rms]=scIntegratorWorkbenchSetup(g).outputs.filter(spec=>spec.window).map(spec=>computeOutput(r,spec));
 assert.ok(Math.abs(residual.window!.start-16.005e-6)<1e-12);
 assert.ok(Math.abs(residual.window!.endEdge!-residual.window!.stop-50e-9)<1e-14);
 assert.equal(residual.window!.stop,samples[1].time);
 assert.ok(Math.abs(residual.value!-Math.abs(sampleAt(residual.points,samples[1].time)!))<1e-14);
 assert.ok(residual.value!>1.1e-3&&residual.value!<1.3e-3);assert.ok(rms.value!>residual.value!);
 assert.ok(Math.abs(samples[1].stepError!-.335e-3)<2e-6);
 g.devices.find(d=>d.id==='CF')!.values.value='4p';const bigger=measureScIntegrator(await simulateSchematic(g));assert.ok(Math.abs(bigger[4].delta!/samples[4].delta!-.5)<.04);
 g.devices.find(d=>d.id==='VIN')!.values.dc='0.98';const negative=measureScIntegrator(await simulateSchematic(g));assert.ok(negative[4].delta!>0);assert.ok(negative[4].ideal>0);
});
test('graphical RC AC complex vectors match the analytic corner and -45 degree phase', async () => {
 const g=schematicExample('rc'); g.analysis={...g.analysis,kind:'ac',start:'10',stop:'1meg'};
 const c=compileSchematic(g),r=await simulateSchematic(g),i=r.nodes.indexOf(c.pinNodes['C1:p'])*2+1;
 const corner=1/(2*Math.PI*10000*1e-9),sample=r.rows.reduce((a,b)=>Math.abs(a[0]-corner)<Math.abs(b[0]-corner)?a:b);
 assert.ok(Math.abs(20*Math.log10(Math.hypot(sample[i],sample[i+1]))+3.0103)<.1);
 assert.ok(Math.abs(Math.atan2(sample[i+1],sample[i])*180/Math.PI+45)<.7);
});
test('graphical inverter DC sweep transitions between supply rails with explicit MOS bodies', async () => {
 const g=schematicExample('inverter'),c=compileSchematic(g),r=await simulateSchematic(g),i=r.nodes.indexOf(c.pinNodes['MN1:d'])+1;
 assert.ok(r.rows[0][i]>1.79); assert.ok(r.rows.at(-1)![i]<.01); assert.equal(r.rows.length,181);
});
test('graphical MOS common source has a biased operating point and negative AC gain', async () => {
 const g=schematicExample('mos'),c=compileSchematic(g),r=await simulateSchematic(g),n=c.pinNodes['MN1:d'],i=r.nodes.indexOf(n)*2+1;
 assert.ok(r.operatingPoint[n]>.3&&r.operatingPoint[n]<1.7); assert.ok(r.rows[0][i]<-1);
 g.analysis.kind='op'; const op=await simulateSchematic(g); assert.equal(op.rows.length,1); assert.equal(op.nodes.length,3);
});
test('non-decade AC stop and descending DC sweeps have valid completion checks', async () => {
 const g=schematicExample('rc');g.analysis={...g.analysis,kind:'ac',start:'10',stop:'11',points:'1'};
 const ac=await simulateSchematic(g);assert.equal(ac.rows.length,1);assert.equal(ac.rows[0][0],10);
 const d=schematicExample('inverter');d.analysis={...d.analysis,start:'1.8',stop:'0',step:'-10m'};
 const dc=await simulateSchematic(d);assert.equal(dc.rows.length,181);assert.ok(dc.rows.at(-1)![0]<.001);
});
