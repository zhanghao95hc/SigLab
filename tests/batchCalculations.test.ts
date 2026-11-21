import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatorBatchExample } from '../src/calculatorBatchExamples.ts';
import { expressionVerdict,gradeCalculation,validateBatchMeasurements,worstMeasurement,type BatchMeasurement } from '../src/batchCalculations.ts';
import { validateCalculations } from '../src/waveCalculationSpec.ts';
const setup=calculatorBatchExample('sram','sweep').setup;
const def={...setup.calculations![0],lower:'100m',upper:'300m'};
function value(v:number|null):BatchMeasurement{return {id:def.id,value:v,unit:'V',message:'',window:{start:1,stop:2},...gradeCalculation(v,def)};}
test('frozen two-sided limits include endpoints and rank by the smaller signed margin',()=>{
 const entries=[.1,.3,.19,.01,.35,null].map(v=>({metric:value(v)}));
 assert.deepEqual(entries.map(r=>r.metric.status),['pass','pass','pass','fail','fail','unavailable']);
 assert.equal(worstMeasurement(entries),entries[3]);
 assert.equal(expressionVerdict([def],[]),'unavailable');
 assert.equal(expressionVerdict([def],[value(null)]),'unavailable');
 assert.equal(expressionVerdict([def],[value(.19)]),'pass');
 assert.equal(expressionVerdict([def,{...def,id:'missing'}],[value(.01)]),'fail');
 assert.equal(gradeCalculation(.1,{...def,lower:'',upper:''}).status,'info');
 assert.throws(()=>validateCalculations([{...def,lower:'400m'}]),/下限/);
});
test('archived scalar, bounds, window and marker cannot disagree',()=>{
 const v=value(.25);
 assert.equal(validateBatchMeasurements([v],[def])[0].status,'pass');
 for(const patch of [{margin:123},{status:'fail'},{marker:2.1},{window:{start:2,stop:1}},{window:undefined}])assert.throws(()=>validateBatchMeasurements([{...v,...patch}],[def]));
 assert.throws(()=>validateBatchMeasurements([v,v],[def]));
});

