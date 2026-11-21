import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import { compileNoise, defaultNoiseConfig, noiseCsv, noiseRms, parseNoiseRaw, validateNoiseConfig } from '../src/noise.ts';
import { defaultExperiment, validateExperiment, resultMatchesCircuit } from '../src/workbenchExperiment.ts';
import { defaultPerformanceConfig, performanceGraph, acPerformanceGraph, transientPerformanceGraph, validatePerformanceConfig, transientMetrics } from '../src/foldedPerformance.ts';
import { foldedDefaults } from '../src/foldedSchema.ts';
import { performanceTopics, validatePerformanceReading } from '../src/foldedPerformanceContent.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';
import type { CircuitResult } from '../src/schematic.ts';

test('NOISE configuration is bounded and cannot inject commands or ambiguous output nodes',()=>{
 const g=schematicExample('rc'),c=defaultNoiseConfig('V1','n2');assert.doesNotThrow(()=>compileNoise(g,c));for(const patch of [{source:'V1\nquit'},{positive:'n2);quit'},{positive:'n2',negative:'n2'},{points:'2.5'},{start:'0'},{stop:'1e20'},{kfN:'-1e-25'},{kfP:'1e-10'},{start:'1',stop:'1.001',points:'1'}])assert.throws(()=>compileNoise(g,{...c,...patch}));assert.throws(()=>validateNoiseConfig({...c,points:'101',start:'1m',stop:'1t'}),/2001/);
});
test('NOISE netlist fixes only AC stimuli and appends explicit thermal/flicker settings',()=>{
 const g=performanceGraph(foldedDefaults,defaultPerformanceConfig),before=JSON.stringify(g),c=compileNoise(g,{...defaultNoiseConfig('VOS','OUTP','OUTN'),kfN:'1e-25',kfP:'2e-25'});
 assert.equal(JSON.stringify(g),before);assert.ok(c.netlist.includes('noise v(OUTP,OUTN) V_VOS dec 40 1 10000000 1'));assert.ok(c.netlist.includes('KF=1e-25 AF=1'));assert.ok(c.netlist.includes('KF=2e-25 AF=1'));assert.equal(c.graph.devices.find(d=>d.id==='VOS')!.values.ac,'1');assert.ok(c.graph.devices.filter(d=>['V','I'].includes(d.kind)&&d.id!=='VOS').every(d=>d.values.ac==='0'));assert.equal(c.graph.devices.find(d=>d.id==='VICM')!.values.dc,'1.2');
});
test('RMS integrates ASD squared over linear frequency, including nonuniform grids',()=>{
 assert.equal(noiseRms([[1,2,3],[5,2,3],[10,2,3]],1),6);assert.equal(noiseRms([[1,2,3],[5,2,3],[10,2,3]],2),9);assert.equal(noiseRms([[1,2,null],[5,2,3]],2),null);assert.equal(noiseRms([[1,2,3]],1),null);assert.ok(noiseCsv({rows:[[1,2,null]]}as never).endsWith('1,2,'));
});
test('ASCII noise parser distinguishes No. Variables from Variables and refuses corrupt tables',()=>{
 const raw='Title: fixture\nFlags: real\nNo. Variables: 3\nNo. Points: 2\nVariables:\n 0 frequency frequency\n 1 onoise_spectrum voltage-density\n 2 inoise_spectrum voltage-density\nValues:\n 0 1\n 2e-9\n 3e-9\n\n 1 10\n 2e-9\n 3e-9\n';assert.equal(parseNoiseRaw(raw).rows[1][0],10);for(const altered of [raw.replace(' 1 10',' 1 0'),raw.replace(' 2e-9',' NaN'),raw.replace('No. Points: 2','No. Points: 2002'),raw.replace(' 1 10',' 4 10'),raw.slice(0,-7)])assert.throws(()=>parseNoiseRaw(altered));
});
test('NOISE snapshots survive test configuration and full project schema validation',()=>{
 const g=schematicExample('rc'),setup=defaultExperiment(g);setup.version=3;setup.noise=defaultNoiseConfig('V1','n2');assert.deepEqual(validateExperiment(setup).noise,setup.noise);assert.throws(()=>validateExperiment({...setup,version:2}),/格式 3/);assert.doesNotThrow(()=>validateProjectBackup({format:'signal-lab-project',version:1,courseVersion:'test',buildId:'test',at:new Date().toISOString(),settings:{'schematic-experiment-v1':setup,'folded-performance-config-v1':defaultPerformanceConfig,'folded-performance-reading-v1':{topic:'noise',step:3}},results:[]}));
 const result={snapshot:compileNoise(g,setup.noise).graph,analysis:compileNoise(g,setup.noise).graph.analysis,netlist:compileNoise(g,setup.noise).netlist,noise:{config:setup.noise}}as CircuitResult;assert.equal(resultMatchesCircuit(result.snapshot,result),true);
});
test('all nineteen performance topics include four explicit steps, definitions and boundaries',()=>{
 assert.equal(performanceTopics.length,19);assert.equal(new Set(performanceTopics.map(t=>t.id)).size,19);for(const t of performanceTopics){assert.equal(t.steps.length,4,t.id);assert.ok(t.formula.length>15&&t.meaning.length>25&&t.pitfall.length>20&&t.boundary.length>20&&t.support.length>3,t.id);}assert.deepEqual(validatePerformanceReading({topic:'psrr',step:2}),{topic:'psrr',step:2});assert.throws(()=>validatePerformanceReading({topic:'other',step:0}));assert.throws(()=>validatePerformanceReading({topic:'noise',step:4}));
});
test('performance fixtures distinguish physical low rail, quiet ground and unit drives',()=>{
 const g=performanceGraph(foldedDefaults,defaultPerformanceConfig);assert.deepEqual(compileSchematic(g).errors,[]);for(const [mode,id]of [['differential','VOS'],['common','VICM'],['positiveSupply','VDD'],['negativeSupply','VSS']]as const){const ac=acPerformanceGraph(g,mode);assert.deepEqual(ac.devices.filter(d=>['V','I'].includes(d.kind)&&d.values.ac==='1').map(d=>d.id),[id]);assert.equal(ac.analysis.kind,'ac');}assert.ok(g.labels!.some(l=>l.name==='VSS'&&l.anchor.device==='MNSL'));assert.ok(g.labels!.some(l=>l.name==='0'&&l.anchor.device==='VSS'));const closed=transientPerformanceGraph(g,foldedDefaults,defaultPerformanceConfig);assert.deepEqual(compileSchematic(closed).errors,[]);assert.equal(closed.devices.filter(d=>['RINP','RINM','RFP','RFM'].includes(d.id)).length,4);assert.equal(closed.devices.find(d=>d.id==='RFP')!.values.value,'1meg');assert.throws(()=>validatePerformanceConfig({...defaultPerformanceConfig,stepMv:0}));
});
test('settling uses the separately solved DC target and refuses an unsettled tail',()=>{
 const g=schematicExample('rc'),result={snapshot:g,operatingPoint:{OUTP:0,OUTN:0},nodes:['OUTP','OUTN'],rows:Array.from({length:501},(_,i)=>{const t=i*1e-8;return[t,t<1e-6?0:.9*(1-Math.exp(-(t-1e-6)/1e-7)),0];})}as unknown as CircuitResult;
 const good=transientMetrics(result,.9,1);assert.equal(good.staticGain,.9);assert.ok(good.settlingSeconds!>6e-7&&good.settlingSeconds!<8e-7);const bad=transientMetrics(result,1,1);assert.equal(bad.settlingSeconds,null);assert.ok(Math.abs(bad.residual!+.1)<1e-6);
});
