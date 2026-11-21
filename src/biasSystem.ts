import type { CourseMosSnapshot } from './courseMos.ts';
import { instrumentCourseMos } from './courseMos.ts';
export const biasSystemDefaults={startup:1,rKohm:5,ratio:4,vdd:3.3,tempC:27,rampNs:100};
export type BiasSystemConfig=typeof biasSystemDefaults;
export function validateBiasSystem(raw:unknown):BiasSystemConfig{if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('自偏置配置无效');const r=raw as Record<string,unknown>;if(Object.keys(r).some(k=>!Object.hasOwn(biasSystemDefaults,k)))throw Error('自偏置配置含未知字段');const c={...biasSystemDefaults,...r} as BiasSystemConfig;for(const[k,a,b]of[['startup',0,1],['rKohm',2,20],['ratio',2,8],['vdd',2.5,3.6],['tempC',-20,100],['rampNs',10,1000]]as const)if(typeof c[k]!=='number'||!Number.isFinite(c[k])||c[k]<a||c[k]>b||(k==='startup'&&!Number.isInteger(c[k])))throw Error('自偏置参数无效：'+k);return c;}
function buildmakeBiasSystemNetlist(raw:BiasSystemConfig,stepNs=10){const c=validateBiasSystem(raw);return `Signal Lab beta-multiplier self bias and MOS startup
* Current reference is self-biased; source voltages are not prescribed after power-up.
VDD vdd 0 PWL(0 0 ${c.rampNs}n ${c.vdd})
MP1 n p vdd vdd P W=10u L=1u
MP2 p p vdd vdd P W=10u L=1u
MN1 n n 0 0 N W=10u L=1u
MN2 p n rs 0 N W=${10*c.ratio}u L=1u
RB rs 0 ${c.rKohm}k
CTRACK p vdd 10p
CP p 0 10f
CN n 0 100f
CRS rs 0 100f
${c.startup?`MPKEEP start n vdd vdd P W=.2u L=1000u
MNDET start n 0 0 N W=20u L=1u`:'VSTART start 0 0'}
MSU p start 0 0 N W=.2u L=1u
CSTART start 0 20f
MNSBP vbp n 0 0 N W=50u L=1u
MBPREF vbp vbp vdd vdd P W=25u L=1u
MNSPC vbpc n 0 0 N W=50u L=1u
RPC vdd ps 12k
MPCREF vbpc vbpc ps vdd P W=25u L=1u
MPNC vbnc p vdd vdd P W=50u L=1u
MNCREF vbnc vbnc ns 0 N W=12.5u L=1u
RNC ns 0 6k
CBP vbp 0 100f
CBPC vbpc 0 100f
CBNC vbnc 0 100f
.model N NMOS(LEVEL=1 VTO=.45 KP=200u LAMBDA=.02 GAMMA=0)
.model P PMOS(LEVEL=1 VTO=-.45 KP=100u LAMBDA=.02 GAMMA=0)
.temp ${c.tempC}
.ic v(n)=0 v(p)=0 v(rs)=0 v(start)=0 v(vbp)=0 v(vbpc)=0 v(vbnc)=0
.options method=gear reltol=1e-6 abstol=1e-14 vntol=1e-8
.control
set noaskquit
set wr_singlescale
set wr_vecnames
save all @mn1[id] @msu[id]
tran ${stepNs}n 50u 0 ${stepNs}n uic
wrdata bias-system.dat v(vdd) v(n) v(p) v(start) v(vbp) v(vbpc) v(vbnc) @mn1[id] @msu[id]
quit
.endc
.end
`;}
export type BiasSystemResult={ mosSnapshot?:CourseMosSnapshot;config:BiasSystemConfig;waveform:number[][];netlist:string;log:string;at:string;engine:string;referenceUa:number;startupUa:number;biases:number[];refinementMv:number};

export function makeBiasSystemNetlist(...args:Parameters<typeof buildmakeBiasSystemNetlist>){return instrumentCourseMos(buildmakeBiasSystemNetlist(...args),'tran');}
