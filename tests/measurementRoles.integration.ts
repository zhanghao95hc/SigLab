import test from 'node:test';
import assert from 'node:assert/strict';
import { advancedSchematicExample,measureScIntegrator } from '../src/schematicExamples.ts';
import { encapsulateDevices,inspectEncapsulation } from '../src/schematicSubcircuits.ts';
import { defaultScIntegratorRoles,roleCapacitance,validateScIntegratorRoles } from '../src/measurementRoles.ts';
import { evaluateCalculation } from '../src/waveCalculator.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { validateCalculations } from '../src/waveCalculationSpec.ts';

test('SC reference roles survive renamed signals, encapsulated capacitors and changed phase-end offsets',async()=>{
 const original=advancedSchematicExample('sc-integrator');
 const result=await simulateSchematic(original),baseline=measureScIntegrator(result);
 assert.ok(baseline.length>=3);
 const graph=structuredClone(original);
 const names:Record<string,string>={OUT:'YOUT',VIN:'AIN',VCM:'MID',PHI1:'SCLK',PHI2:'ICLK'};
 for(const label of graph.labels??[])label.name=names[label.name]??label.name;
 const ports=inspectEncapsulation(graph,['CS','CF']).map(p=>({...p,include:true}));
 const packed=encapsulateDevices(graph,['CS','CF'],{id:'MEAS_CAPS',name:'MEAS_CAPS',library:'test',ports,instanceId:'XMEAS'}).graph;
 const measured=await simulateSchematic(packed);
 const roles={...defaultScIntegratorRoles,output:'YOUT',input:'AIN',common:'MID',sampleClock:'SCLK',integrateClock:'ICLK',samplingCap:'XMEAS.CS',feedbackCap:'XMEAS.CF'};
 const samples=measureScIntegrator(measured,roles);assert.equal(samples.length,baseline.length);
 for(let i=0;i<samples.length;i++){assert.ok(Math.abs(samples[i].output-baseline[i].output)<1e-6);assert.ok(Math.abs(samples[i].ideal-baseline[i].ideal)<1e-6);}
 const [definition]=validateCalculations([{id:'bound',name:'bound SC',formula:'V(YOUT)',analysis:'tran',projection:'real',metric:'endError',level:'0',reference:'sc-step',scRoles:roles,window:{mode:'range',start:'16u',stop:String(samples[1].time)}}]);
 const value=evaluateCalculation(measured,definition);assert.ok(value.value!==null);assert.ok(Math.abs(value.value!-Math.abs(samples[1].stepError!))<1e-10);
 const proportional=measureScIntegrator(measured,{...roles,marginMode:'fraction',margin:'.01'});
 assert.equal(proportional.length,samples.length);assert.notEqual(proportional[1].time,samples[1].time);
 const instance=packed.devices.find(d=>d.id==='XMEAS')!;instance.instanceValues={'CS.value':'3p'};
 assert.equal(roleCapacitance(packed,'XMEAS.CS'),3e-12);
 assert.throws(()=>roleCapacitance(packed,'XMEAS.MISSING'),/不存在/);
 assert.throws(()=>validateScIntegratorRoles({...roles,marginMode:'fraction',margin:'.9'}),/比例/);
});
