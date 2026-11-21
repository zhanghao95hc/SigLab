import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDefaults,validateAcquisition,convertJoint,runAcquisition} from '../src/acquisitionProject.ts';
import {extractSnm}from'../src/sramSnm.ts';
import{sramTransfer}from'../src/sram.ts';
import{defaults}from'../src/models.ts';
import{columnDefaults,validateColumn,makeColumnNetlist}from'../src/sramColumn.ts';
test('Joint SAR executes the finite DAC and reference recurrences, preserving a zero-input metastable decision',()=>{
 const c={...projectDefaults,dacTauNs:.01,comparatorTauNs:.01};for(let k=0;k<4096;k+=17)assert.equal(convertJoint((k+.3)/4096,c).code,k);
 const zero=convertJoint(.5,c);assert.equal(zero.steps[0].keep,null);assert.equal(zero.steps[0].requiredNs,null);assert.equal(zero.code,null);
 const slow=convertJoint(.63,{...c,dacTauNs:50});assert.notEqual(slow.code,Math.floor(.63*4096));assert.ok(slow.steps.some(s=>s.wrong));
 const ref=convertJoint(.63,{...c,refChargeFc:200,refRohm:100000});assert.ok(ref.steps.at(-1)!.reference<.99);assert.notEqual(ref.code,Math.floor(.63*4096));
});
test('Joint project noise and time jitter are reproducible and follow the independent small-jitter limit',()=>{
 const base=runAcquisition({...projectDefaults,inputBin:127}),jitter=runAcquisition({...projectDefaults,inputBin:127,jitterPs:100000});
 assert.ok(base.sndr!>65);assert.ok(jitter.sndr!<base.sndr!-20);assert.ok(Math.abs(jitter.sndr!-jitter.jitterLimit!)<2);
 assert.deepEqual(jitter.samples,runAcquisition(jitter.config).samples);assert.notDeepEqual(jitter.samples,runAcquisition({...jitter.config,seed:14}).samples);
});
test('Invalid conversions are excluded from spectral claims and buffer flow conserves every valid word',()=>{
 for(const patch of[{consumeKHz:20,bufferWords:32},{clockMHz:.1,fsKHz:1000},{comparatorTauNs:100}]){
 const m=runAcquisition({...projectDefaults,...patch});assert.equal(m.written+m.overflows+m.busy+m.unresolved,1024);assert.equal(m.written-m.consumed,m.queue);assert.ok(m.queue<=m.config.bufferWords);if(m.busy||m.unresolved)assert.equal(m.sndr,null);}
 const alias=runAcquisition({...projectDefaults,inputBin:533,aaPoleKHz:5});assert.equal(alias.aliasHz,491*100000/1024);assert.ok(alias.filterGain<.1);
 assert.throws(()=>validateAcquisition({...projectDefaults,bits:10.5}));assert.throws(()=>validateAcquisition({...projectDefaults,command:'anything'}));
});
test('A busy single sample-and-hold stays frozen, and FIFO spectra require a complete readout',()=>{
 const busy=runAcquisition({...projectDefaults,fsKHz:1000,clockMHz:25});
 assert.ok(busy.busy>0);
 for(let i=1;i<busy.samples.length;i++)if(busy.samples[i].status==='控制器忙'){
  assert.equal(busy.samples[i].held,busy.samples[i-1].held);
  assert.equal(busy.samples[i].code,null);
 }
 const dropped=runAcquisition({...projectDefaults,consumeKHz:20,bufferWords:32});
 assert.ok(dropped.overflows>0&&dropped.sndr!==null);
 assert.equal(dropped.fifoSpectrum.sndr,null);
 assert.ok(dropped.readout.some((word,i)=>i>0&&word.sample>dropped.readout[i-1].sample+1));
 const full=runAcquisition(projectDefaults);
 assert.equal(full.readout.length,1024);
 assert.equal(full.fifoSpectrum.sndr,full.sndr);
 assert.ok(full.readout.every((word,i)=>word.sample===i&&word.timeUs>=full.samples[i].timeUs+(full.acqNs+full.conversionNs)/1000));
});
test('SNM geometry has no square between identical boundaries and converges for a sharp symmetric inverter',()=>{
 const line=Array.from({length:501},(_,i)=>({x:i/500,y:1-i/500}));assert.equal(extractSnm(line,1).snm,0);
 const sharp=Array.from({length:2001},(_,i)=>({x:i/2000,y:1/(1+Math.exp((i/2000-.5)*1000))}));assert.ok(Math.abs(extractSnm(sharp,1).snm-.5)<.02);
 const p=defaults.sram,build=(read:boolean,res:number)=>{const data=Array.from({length:1201},(_,i)=>({x:p.vdd*i/1200,y:sramTransfer(p,p.vdd*i/1200,read)}));return extractSnm(data,p.vdd,res);};
 const hold=build(false,1200),read=build(true,1200),finer=build(true,2400);assert.ok(hold.snm>read.snm&&read.snm>.1);assert.ok(Math.abs(finer.snm-read.snm)<.003);for(const s of read.squares)assert.ok(s.size>=read.snm&&s.x+s.size<=p.vdd&&s.y+s.size<=p.vdd);
});
test('Connected SRAM column shares actual BL/BLB nets and rejects unsafe and unbounded settings',()=>{
 const n=makeColumnNetlist(columnDefaults);assert.equal((n.match(/^M\w+/gm)||[]).length,26);assert.match(n,/MSIA sx bl tail/);assert.match(n,/MAL bl wl q/);assert.doesNotMatch(n,/VIN1|SPREL/);assert.throws(()=>validateColumn({...columnDefaults,bitlineFf:1e9}));
});
test('Finite acquisition preserves equilibrium kT/C variance instead of filtering it as a frozen input noise source',()=>{
 const c={...projectDefaults,fsKHz:1000,ronKohm:100,capPf:10,acqPct:40},m=runAcquisition(c),omega=2*Math.PI*c.inputBin/1024,alpha=Math.exp(-400/1000),phase=-Math.atan(m.fin/(c.aaPoleKHz*1000)),rcPhase=-Math.atan2(alpha*Math.sin(omega),1-alpha*Math.cos(omega));
 const variance=m.samples.reduce((sum,r)=>{const expected=.5+.45*m.filterGain*m.rcGain*Math.sin(omega*r.sample+phase+rcPhase);return sum+(r.held-expected)**2;},0)/m.samples.length;
 assert.ok(Math.abs(variance/m.thermalV**2-1)<.25);const degenerate=runAcquisition({...projectDefaults,inputBin:512});assert.equal(degenerate.sndr,null);assert.deepEqual(degenerate.powers,[]);
});
