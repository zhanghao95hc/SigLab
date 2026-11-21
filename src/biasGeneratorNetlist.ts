import type { CourseMosSnapshot } from './courseMos.ts';
import { instrumentCourseMos } from './courseMos.ts';
import { biasAnalysis,biasSpec,validateBiasConfig } from './biasGenerator.ts';
import type { BiasConfig } from './biasGenerator.ts';
function buildmakeBiasGeneratorNetlist(input:BiasConfig) {
  const c=validateBiasConfig(input),a=biasAnalysis(c),s=a.spec,pm=s.pmos;
  const n=(v:number)=>Number(v.toPrecision(12));
  const refBody=c.wrongBody?'sr':pm?'VDD':'0';
  const reference=c.mode==='diode'?`MGEN gate gate sr ${refBody} ${pm?'PCH':'NCH'} W=${a.refWidth}u L=1u`:
    `MGEN dr gate sr ${refBody} ${pm?'PCH':'NCH'} W=${a.refWidth}u L=1u
* Ideal DC servo only: no MOS EA / compensation / startup claim.
BREG gate 0 V=min(max(${s.vdd/2}+100000*(v(dr)-${s.drain}),.05),${s.vdd-.05})`;
  const dr=c.mode==='diode'?'gate':'dr',i=a.refCurrent;
  return `VBP VBPC VBNC generation and same-position replica bench
VDD VDD 0 ${s.vdd}
${s.kind==='vbp'?'VSR sr 0 '+s.vdd:pm?`RSHIFT VDD sr ${n(a.resistance)}`:`RSHIFT sr 0 ${n(a.resistance)}`}
${pm?`IREF ${dr} 0 ${c.mode==='diode'?`PULSE(${i} ${i*1.1} 1u 2n 2n 10u 20u)`:i}`:`IREF VDD ${dr} ${c.mode==='diode'?`PULSE(${i} ${i*1.1} 1u 2n 2n 10u 20u)`:i}`}
${reference}
VMAIN drain 0 ${a.drain}
VSMAIN sm 0 ${a.source}
MMAIN drain gate sm ${pm?'VDD':'0'} ${pm?'PCH':'NCH'} W=${s.width}u L=1u
CREF gate 0 .2p
.model NCH NMOS LEVEL=1 VTO=.45 KP=200u LAMBDA=${c.lambda} GAMMA=${c.gamma} PHI=.6
.model PCH PMOS LEVEL=1 VTO=-.45 KP=100u LAMBDA=${c.lambda} GAMMA=${c.gamma} PHI=.6
.options reltol=1e-7 abstol=1e-13 vntol=1e-8
${c.mode==='replica'?`.nodeset v(sr)=${s.source} v(dr)=${s.drain} v(gate)=${a.gate}`:''}
.control
set noaskquit
set wr_singlescale
set wr_vecnames
op
print v(gate) v(sr) v(${dr}) @mgen[id] @mmain[id] @mgen[vgs] @mmain[vgs] @mgen[vds] @mmain[vds] @mgen[vbs] @mmain[vbs]
dc VMAIN ${s.drain-.4} ${s.drain+.4} .01
let imain=abs(i(VMAIN))
wrdata bias-dc.dat imain v(gate) v(sr)
${c.mode==='diode'?`tran .2n 3u 0 .2n
let imain=abs(i(VMAIN))
wrdata bias-tran.dat v(gate) v(sr) imain`:'* Replica servo mode validates DC only. No transient stability claim.'}
quit
.endc
.end
`;
}
export type BiasGeneratorResult={ mosSnapshot?:CourseMosSnapshot;config:BiasConfig;op:Record<string,number>;sweep:number[][];waveform:number[][]|null;netlist:string;log:string;engine:string;at:string};

export function makeBiasGeneratorNetlist(...args:Parameters<typeof buildmakeBiasGeneratorNetlist>){return instrumentCourseMos(buildmakeBiasGeneratorNetlist(...args),'op');}
