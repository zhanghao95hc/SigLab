import test from 'node:test';
import assert from 'node:assert/strict';
import { expressionWave, compileExpression } from '../src/waveExpression.ts';
import { evaluateCalculation } from '../src/waveCalculator.ts';
import type { CalcDefinition } from '../src/waveCalculationSpec.ts';
import type { CircuitResult } from '../src/schematic.ts';
import { validateCalculations } from '../src/waveCalculationSpec.ts';
const definition:CalcDefinition={id:'test',name:'A − B',formula:'V(A)-V(B)',analysis:'tran',projection:'real',metric:'rms',level:'1'};
function fixture(kind:'ac'|'tran'|'dc',rows:number[][]){
 return {analysis:{kind},nodes:['A','B'],rows,branchCurrents:{sources:['V1'],rows:rows.map(row=>[row[0],2,...(kind==='ac'?[0]:[])])}} as CircuitResult;
}
const near=(a:number|null|undefined,b:number)=>assert.ok(a!=null&&Math.abs(a-b)<1e-10,JSON.stringify({a,b}));
test('operates on complex AC vectors before projection and tracks electrical units',()=>{
 const r=fixture('ac',[[1,0,2,1,1],[10,0,2,1,1]]);
 near(expressionWave(r,'(V(a) / V(B))','real').points[0].y,1);
 near(expressionWave(r,'V(A)/V(B)','phase').points[0].y,45);
 assert.equal(expressionWave(r,'V(A) / I(V1)','mag').unit,'Ω');
 assert.equal(expressionWave(r,'V(A) * I(V1)','mag').unit,'W');
 near(expressionWave(r,'(1V - 2mV) * -2','real').points[0].y,-1.996);
 assert.throws(()=>compileExpression('I(V1) + 2V'),/单位/);
 assert.throws(()=>compileExpression('V(A); return 7'));
 assert.throws(()=>compileExpression('('.repeat(90)+'1'+')'.repeat(90)));
});
test('clipped nonuniform ramp has exact time integral, RMS and interpolated directed edge',()=>{
 const r=fixture('tran',[[0,0,0],[.7,.7,0],[2,2,0],[3,3,0]]);
 const d={...definition,window:{mode:'range' as const,start:'.5',stop:'2.5'}};
 near(evaluateCalculation(r,d).value,Math.sqrt((.25+1.25+6.25)/3));
 const area=evaluateCalculation(r,{...d,metric:'integral'});near(area.value,3);assert.equal(area.metricUnit,'V·s');
 near(evaluateCalculation(r,{...d,metric:'rising'}).marker,1);
 near(evaluateCalculation(r,{...d,metric:'falling',formula:'3V - V(A)'}).value,2);
 near(evaluateCalculation(r,{...d,metric:'rise'}).value,1.6);
 near(evaluateCalculation(r,{...d,metric:'endError',level:'2.4'}).value,.1);
 assert.equal(evaluateCalculation(r,{...d,metric:'falling'}).value,null);
 const flat=fixture('tran',[[0,0,0],[1,1,0],[2,1,0],[3,0,0]]);
 assert.equal(evaluateCalculation(flat,{...definition,metric:'rising'}).value,null);
});
test('ratio gaps remain gaps, unavailable windows and missing operands stay distinguishable',()=>{
 const r=fixture('tran',[[0,1,1],[1,2,0],[2,3,2]]);
 const d={...definition,formula:'V(A) / V(B)'};
 const v=evaluateCalculation(r,d);assert.equal(v.points[1].y,null);assert.equal(v.value,null);assert.match(v.message,/未定义/);
 assert.match(evaluateCalculation(r,{...d,formula:'V(gone)'}).message,/没有保存/);
 assert.match(evaluateCalculation(r,{...d,window:{mode:'range',start:'0',stop:'3'}}).message,/超出/);
 assert.throws(()=>validateCalculations([{...d,window:{mode:'range',start:'1',stop:'1'}}]));
 const tiny=fixture('tran',[[0,1e-80,1e-80],[1,1e-80,1e-80]]);
 near(evaluateCalculation(tiny,d).value,1);
});
test('AC bounds interpolate in log frequency, descending DC clips in physical sweep coordinates',()=>{
 const ac=fixture('ac',[[1,1,0,1,0],[100,.1,0,1,0]]);
 const v=evaluateCalculation(ac,{...definition,analysis:'ac',formula:'V(A)/V(B)',projection:'db',window:{mode:'range',start:'1',stop:'10'},metric:'last'});
 near(v.value,-10);
 const dc=fixture('dc',[[1,1,0],[0,0,0],[-1,-1,0]]);
 near(evaluateCalculation(dc,{...definition,analysis:'dc',window:{mode:'range',start:'-.5',stop:'.5'},metric:'last'}).value,.5);
 assert.throws(()=>validateCalculations([definition,definition]),/重复/);
});

