import type { CourseMosSnapshot } from './courseMos.ts';
import { instrumentCourseMos } from './courseMos.ts';
import type { Params } from './models.ts';
import { foldedBias, foldedDevices } from './folded.ts';
import { generatedBiasCircuit } from './biasGenerator.ts';
import type { GeneratedBiasMode } from './biasGenerator.ts';
import { mosCmfbDevices } from './foldedMosCmfb.ts';
import type { FoldedCmfbMode } from './foldedMosCmfb.ts';
function buildmakeFoldedNetlist(p:Params,stepNs=.5,biasMode:GeneratedBiasMode='ideal',cmfbMode:FoldedCmfbMode='behavioral',analysis:'tran'|'cmac'|'dmac'='tran') {
  const b=foldedBias(p);
  const gmEaEstimate=Math.sqrt(2*.0002*p.ov*p.ov*.001),rEa=p.cmgain/gmEaEstimate;
  if(!b.valid) throw new Error('偏置不可行：先检查折叠支路正电流、输入共模与输出饱和余量。');
  return `Full differential folded cascode OTA - ${biasMode==='generated'?'MOS-resistor bias generators':'ideal biases'} and behavioral CT CMFB
* Left outn; right outp. All MOS terminals match the drawing. LEVEL 1 educational model.
VDD VDD 0 ${p.vdd}
VBT vbt 0 ${b.vbt}
${biasMode==='generated'?generatedBiasCircuit(p):`VBP vbp 0 ${b.vbp}\nVBPC vbpc 0 ${b.vbpc}\nVBNC vbnc 0 ${b.vbnc}`}
${analysis==='dmac'?`BVIP vip 0 V=${p.vcm}+.5*v(dx)
BVIN vin 0 V=${p.vcm}-.5*v(dx)
EVFB dint 0 VALUE={-(v(outp)-v(outn))}
VLOOPD dx dint DC 0 AC 1`:`VIP vip 0 ${analysis==='tran'?`PULSE(${p.vcm} ${p.vcm+.0005} 4u 2n 2n 20u 40u)`:p.vcm}
VIN vin 0 ${analysis==='tran'?`PULSE(${p.vcm} ${p.vcm-.0005} 4u 2n 2n 20u 40u)`:p.vcm}`}
${foldedDevices(p).map(d=>`${d.id} ${d.d} ${d.g} ${d.s} ${d.b==='VSS'?'0':'VDD'} ${d.type==='NMOS'?'NCH':'PCH'} W=${d.w}u L=1u`).join('\n').replaceAll(' VSS ',' 0 ')}
CLP outp 0 ${p.cl}p
CLN outn 0 ${p.cl}p
RSP outp sense ${p.rsense}k
RSN outn sense ${p.rsense}k
CS sense 0 ${p.csense}p
${cmfbMode==='mos'?`VCMREF cmref 0 ${p.cmref}
${mosCmfbDevices.map(([id,d,g,s,bulk,type,w])=>`${id} ${d} ${g} ${s} ${bulk} ${type==='PMOS'?'PCH':'NCH'} W=${w}u L=1u`).join('\n')}
VBN0 vbn0 0 ${b.vbn}
RLOAD eaout vbn0 ${rEa}
CEA eaout 0 ${1/(2*Math.PI*p.cmpole*1e3*rEa)}
VLOOP vbn eaout DC 0 AC ${analysis==='cmac'?1:0}`:`BERROR command 0 V=${b.vbn}+min(max(${p.cmgain}*(v(sense)-${p.cmref}),${-p.ov/2}),${p.ov/2})
REA command vbn 10k
CEA vbn 0 ${1/(2*Math.PI*p.cmpole*1e3*1e4)}`}
IPERTP 0 outp PULSE(0 ${p.disturb}u 1u 2n 2n 20u 40u)
IPERTN 0 outn PULSE(0 ${p.disturb}u 1u 2n 2n 20u 40u)
.model NCH NMOS LEVEL=1 VTO=.45 KP=200u LAMBDA=.02 GAMMA=0
.model PCH PMOS LEVEL=1 VTO=-.45 KP=100u LAMBDA=.02 GAMMA=0
.options reltol=1e-5 abstol=1e-12 vntol=1e-7
.control
set noaskquit
set wr_singlescale
set wr_vecnames
op
print v(outp) v(outn) v(sense) v(vbn) v(fxL) v(fxR) v(nsL) v(nsR) v(tail) v(vbp) v(vbpc) v(vbnc)
${[...foldedDevices(p).map(d=>d.id),...(cmfbMode==='mos'?mosCmfbDevices.map(d=>d[0]):[])].map(id=>`print @${id.toLowerCase()}[id] @${id.toLowerCase()}[gm] @${id.toLowerCase()}[vds] @${id.toLowerCase()}[vdsat]`).join('\n')}
${analysis==='tran'?`tran ${stepNs}n 8u 0 ${stepNs}n
let vcm=(v(outp)+v(outn))/2
let vod=v(outp)-v(outn)
wrdata folded-tran.dat v(outp) v(outn) vcm v(vbn) v(sense) vod`:`ac dec 80 1 1G
let loopgain=${analysis==='cmac'?'-v(eaout)/v(vbn)':'-v(dint)/v(dx)'}
let loopdb=db(loopgain)
let loopphase=${180/Math.PI}*cph(loopgain)
wrdata folded-ac.dat loopdb loopphase`}
quit
.endc
.end
`;
}
export type FoldedSpiceResult={ measurementWaveform?:number[][]; mosSnapshot?:CourseMosSnapshot;params:Params;biasMode?:GeneratedBiasMode;cmfbMode?:FoldedCmfbMode;loops?:{common:number[][];differential:number[][]};waveform:number[][];devices:{id:string;current:number;gm:number;margin:number}[];op:Record<string,number>;log:string;netlist:string;at:string;engine:string;refinementMv:number};

export function makeFoldedNetlist(...args:Parameters<typeof buildmakeFoldedNetlist>){return instrumentCourseMos(buildmakeFoldedNetlist(...args),'op');}
