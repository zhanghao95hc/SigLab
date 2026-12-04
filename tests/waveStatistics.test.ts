import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWaveStatistics,waveStatisticsCsv } from '../src/waveStatistics.ts';
const near=(actual:number|null,expected:number,tolerance=1e-12)=>assert.ok(actual!==null&&Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);

test('wave amplitude distribution counts every raw sample, with population sigma and interpolated quantiles',()=>{
 const stats=analyzeWaveStatistics([1,2,3,4].map((y,x)=>({x,y})),{bins:2});
 assert.equal(stats.sampleCount,4);near(stats.mean,2.5);near(stats.standardDeviation,Math.sqrt(1.25));near(stats.rms,Math.sqrt(7.5));
 near(stats.p1,1.03);near(stats.median,2.5);near(stats.p99,3.97);
 assert.deepEqual(stats.histogram.map(bin=>bin.count),[2,2]);assert.equal(stats.histogram.at(-1)!.upper,4);assert.equal(stats.cdf.at(-1)!.probability,1);
});

test('adaptive sample distribution and interval weighted statistics have different meanings',()=>{
 const stats=analyzeWaveStatistics([{x:0,y:0},{x:.1,y:0},{x:1,y:1}]);
 near(stats.mean,1/3);near(stats.rms,Math.sqrt(1/3));near(stats.weightedMean,.45);near(stats.weightedRms,Math.sqrt(.3));
 near(stats.weightedStandardDeviation,Math.sqrt(.0975));assert.equal(stats.coverage,1);
});

test('window boundaries are interpolated for integration without inventing distribution samples',()=>{
 const stats=analyzeWaveStatistics([{x:0,y:0},{x:2,y:2},{x:4,y:4}],{range:[1,3]});
 assert.equal(stats.sampleCount,1);assert.equal(stats.min,2);assert.equal(stats.max,2);near(stats.weightedMean,2);near(stats.weightedRms,Math.sqrt(13/3));near(stats.coveredSpan,2);
 const between=analyzeWaveStatistics([{x:0,y:0},{x:10,y:10}],{range:[3,4]});
 assert.equal(between.sampleCount,0);assert.equal(between.mean,null);near(between.weightedMean,3.5);near(between.weightedRms,Math.sqrt(37/3));
});

test('engineering notation boundary rounding includes only the original boundary sample',()=>{
 const stats=analyzeWaveStatistics([{x:0,y:0},{x:1e-7,y:1},{x:1e-6,y:2}],{range:[100*1e-9,900*1e-9]});
 assert.equal(stats.sampleCount,1);assert.equal(stats.mean,1);
 const outside=analyzeWaveStatistics([{x:1e-7-1e-12,y:8},{x:1e-7,y:1},{x:1e-6,y:2}],{range:[100*1e-9,900*1e-9]});
 assert.equal(outside.sampleCount,1);assert.equal(outside.mean,1);
});

test('null and nonfinite samples interrupt integration rather than bridging missing signal',()=>{
 const points=[{x:0,y:0},{x:1,y:1},{x:2,y:null},{x:3,y:3},{x:4,y:4}];
 const stats=analyzeWaveStatistics(points);assert.equal(stats.sampleCount,4);assert.equal(stats.missingCount,1);assert.equal(stats.coveredSpan,2);assert.equal(stats.coverage,.5);
 near(stats.weightedMean,2);near(stats.weightedRms,Math.sqrt(19/3));assert.match(stats.weightingMessage,/缺失区段已排除/);
 const nan=analyzeWaveStatistics([{x:0,y:0},{x:1,y:NaN},{x:2,y:2},{x:NaN,y:5},{x:3,y:3}]);
 assert.equal(nan.sampleCount,3);assert.equal(nan.missingCount,1);assert.equal(nan.invalidXCount,1);assert.equal(nan.weightedMean,null);
});

test('descending sweeps preserve interval statistics while repeated traversal is not integrated',()=>{
 const points=[{x:0,y:0},{x:1,y:1},{x:4,y:4}],a=analyzeWaveStatistics(points),b=analyzeWaveStatistics([...points].reverse());
 near(b.mean,a.mean!);near(b.weightedMean,a.weightedMean!);near(b.weightedRms,a.weightedRms!);assert.equal(b.coveredSpan,4);
 const loop=analyzeWaveStatistics([{x:0,y:0},{x:1,y:1},{x:0,y:2}]);assert.equal(loop.sampleCount,3);assert.equal(loop.weightedMean,null);assert.match(loop.weightingMessage,/不是单调扫描/);
});

test('constant, empty and out of range vectors remain explicit and CDF retains duplicate mass',()=>{
 const constant=analyzeWaveStatistics(Array.from({length:10},(_,x)=>({x,y:-.25})));near(constant.standardDeviation,0);near(constant.rms,.25);near(constant.weightedRms,.25);
 assert.deepEqual(constant.histogram,[{lower:-.25,upper:-.25,count:10,probability:1}]);assert.deepEqual(constant.cdf,[{value:-.25,count:10,probability:1}]);
 const repeated=analyzeWaveStatistics([0,0,1,1,1].map((y,x)=>({x,y})));assert.deepEqual(repeated.cdf,[{value:0,count:2,probability:.4},{value:1,count:5,probability:1}]);
 const empty=analyzeWaveStatistics([]);assert.equal(empty.range,null);assert.equal(empty.sampleCount,0);assert.equal(empty.mean,null);
 const outside=analyzeWaveStatistics([{x:0,y:1},{x:1,y:2}],{range:[3,4]});assert.equal(outside.range,null);assert.equal(outside.sampleCount,0);assert.equal(outside.weightedRms,null);
 assert.throws(()=>analyzeWaveStatistics([],{range:[1,1]}),/统计范围/);assert.throws(()=>analyzeWaveStatistics([],{bins:1.5}),/分箱数/);
});

test('64k raw points retain a narrow spike and large-offset sigma without spread argument limits',()=>{
 const points=Array.from({length:65536},(_,x)=>({x,y:x===32001?1000:Math.sin(x/100)})),stats=analyzeWaveStatistics(points,{bins:64});
 assert.equal(stats.sampleCount,65536);assert.equal(stats.max,1000);assert.ok(stats.rms!>3.9);assert.equal(stats.histogram.reduce((count,bin)=>count+bin.count,0),65536);assert.equal(stats.cdf.at(-1)!.count,65536);
 const offset=analyzeWaveStatistics([1,2,3].map((y,x)=>({x,y:1e12+y})));near(offset.mean,1e12+2);near(offset.standardDeviation,Math.sqrt(2/3));
 const hugeConstant=analyzeWaveStatistics([{x:0,y:1e200},{x:1,y:1e200}]);assert.equal(hugeConstant.rms,1e200);assert.equal(hugeConstant.weightedRms,1e200);
});

test('statistics CSV has exact range and full distribution, with quoted names and missing metrics empty',()=>{
 const stats=analyzeWaveStatistics([{x:0,y:0},{x:1,y:1}],{range:[.2,.8]}),csv=waveStatisticsCsv(stats,{label:'V("A,B")',unit:'V',axisUnit:'s'});
 assert.ok(csv.startsWith('\ufeff'));assert.ok(csv.includes('"source","V(""A,B"")"'));assert.ok(csv.includes('"range","start","0.2","s"'));assert.ok(csv.includes('"metric","mean","","V"'));assert.ok(csv.includes('"integration","covered_span","0.6000000000000001","s"'));
 const raw=waveStatisticsCsv(analyzeWaveStatistics([1,2,3].map((y,x)=>({x,y}))),{label:'trace',unit:'A'});assert.equal(raw.split('\r\n').filter(row=>row.startsWith('"cdf"')).length,3);
});
