import type { CourseMosSnapshot } from './courseMos.ts';
import { instrumentCourseMos } from './courseMos.ts';
export const columnDefaults={operation:'write-read' as 'read'|'write-read',vdd:1.8,initial:0,data:1,pd:2,pu:1,pg:1,bitlineFf:100,driverW:4,saeDelayNs:.6,senseOffsetMv:0};
export type ColumnConfig=typeof columnDefaults;
export function validateColumn(raw:unknown):ColumnConfig{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('SRAM 列配置无效');const r=raw as ColumnConfig;if(Object.keys(r).some(k=>!Object.hasOwn(columnDefaults,k))||!['read','write-read'].includes(r.operation))throw Error('SRAM 列类型无效');
 const out={...columnDefaults,...r};for(const [k,min,max]of [['vdd',1,2],['initial',0,1],['data',0,1],['pd',.5,6],['pu',.3,3],['pg',.3,4],['bitlineFf',20,1000],['driverW',.5,12],['saeDelayNs',0,2],['senseOffsetMv',-50,50]] as const){const n=out[k];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||(['initial','data'].includes(k)&&!Number.isInteger(n)))throw Error('SRAM 列参数超出范围：'+k);}return out;
}
function buildmakeColumnNetlist(input:ColumnConfig,stepPs=2){
 const c=validateColumn(input),v=c.vdd,w=c.driverW,readStart=c.operation==='read'?1:5,sae=readStart+c.saeDelayNs;
 const wl=c.operation==='read'?`PWL(0 0 1n 0 1.02n ${v} 4n ${v} 4.02n 0)`:`PWL(0 0 1n 0 1.02n ${v} 3n ${v} 3.02n 0 5n 0 5.02n ${v} 9n ${v} 9.02n 0)`;
 const pre=c.operation==='read'?`PWL(0 0 .8n 0 .82n ${v})`:`PWL(0 0 .6n 0 .62n ${v} 3.5n ${v} 3.52n 0 4.8n 0 4.82n ${v})`;
 const we=c.operation==='read'?'0':`PWL(0 0 .7n 0 .72n ${v} 3.2n ${v} 3.22n 0)`;
 return `Signal Lab - connected 6T SRAM column, real MOS precharge/write/sense
* Explicit BL nodes join cell access transistors, precharge, write driver and sense input GATES.
VDD vdd 0 ${v}
VWL wl 0 ${wl}
VPRE preb 0 ${pre}
VWE we 0 ${we}
EWEB web 0 VALUE={${v}-v(we)}
VD d 0 ${c.data*v}
VDB db 0 ${(1-c.data)*v}
VSAE sae 0 PWL(0 0 ${sae}n 0 ${sae+.02}n ${v})
MPQ q qb vdd vdd P W=${c.pu}u L=1u
MNQ q qb 0 0 N W=${c.pd}u L=1u
MPQB qb q vdd vdd P W=${c.pu}u L=1u
MNQB qb q 0 0 N W=${c.pd}u L=1u
MAL bl wl q 0 N W=${c.pg}u L=1u
MAR blb wl qb 0 N W=${c.pg}u L=1u
MPL bl preb vdd vdd P W=${2*w}u L=1u
MPR blb preb vdd vdd P W=${2*w}u L=1u
MEQ bl preb blb vdd P W=${w}u L=1u
${['bl','blb'].map((out,i)=>`MPEN${i} p${i} web vdd vdd P W=${2*w}u L=1u
MPD${i} ${out} ${i?'d':'db'} p${i} vdd P W=${2*w}u L=1u
MND${i} ${out} ${i?'d':'db'} n${i} 0 N W=${w}u L=1u
MNEN${i} n${i} we 0 0 N W=${w}u L=1u`).join('\n')}
MSPA sa sab vdd vdd P W=${2*w}u L=1u
MSPB sab sa vdd vdd P W=${2*w}u L=1u
MSNA sa sab sx 0 N W=${w}u L=1u
MSNB sab sa sxb 0 N W=${w}u L=1u
MSIA sx bl tail 0 NL W=${w}u L=1u
MSIB sxb blb tail 0 N W=${w}u L=1u
MST tail sae 0 0 N W=${2*w}u L=1u
MSRA sa sae vdd vdd P W=${2*w}u L=1u
MSRB sab sae vdd vdd P W=${2*w}u L=1u
CQ q 0 10f
CQB qb 0 10f
CBL bl 0 ${c.bitlineFf}f
CBLB blb 0 ${c.bitlineFf}f
CSA sa 0 20f
CSAB sab 0 20f
CSX sx 0 5f
CSXB sxb 0 5f
CT tail 0 5f
.model N NMOS(LEVEL=1 VTO=.4 KP=200u LAMBDA=.01 GAMMA=0 CGSO=1e-10 CGDO=1e-10)
.model NL NMOS(LEVEL=1 VTO=${.4+c.senseOffsetMv/1000} KP=200u LAMBDA=.01 GAMMA=0 CGSO=1e-10 CGDO=1e-10)
.model P PMOS(LEVEL=1 VTO=-.4 KP=100u LAMBDA=.01 GAMMA=0 CGSO=1e-10 CGDO=1e-10)
.ic v(q)=${c.initial*v} v(qb)=${(1-c.initial)*v} v(bl)=${v} v(blb)=${v} v(sa)=${v} v(sab)=${v} v(sx)=.5 v(sxb)=.5 v(tail)=0
* Charge tolerance is 1e-17 C; both 2 ps and 1 ps runs are compared before reporting.
.options method=gear reltol=1e-5 abstol=1e-14 vntol=1e-8 chgtol=1e-17
.control
set noaskquit
set wr_singlescale
set wr_vecnames
tran ${stepPs}p 10n 0 ${stepPs}p
wrdata column.dat v(q) v(qb) v(bl) v(blb) v(sa) v(sab) v(wl) v(sae) v(preb) v(we)
quit
.endc
.end
`;
}
export type ColumnResult={ mosSnapshot?:CourseMosSnapshot;config:ColumnConfig;waveform:number[][];netlist:string;log:string;at:string;engine:string;readBit:number|null;expected:number;stored:number|null;passed:boolean;refinementMv:number;deadlineNs:number;bitlineAtSenseMv:number};
export function columnAt(rows:number[][],t:number){let i=rows.findIndex(r=>r[0]>=t);if(i<=0)return i===0?rows[0]:rows.at(-1)!;const a=rows[i-1],b=rows[i],f=(t-a[0])/(b[0]-a[0]);return a.map((x,k)=>k?x+f*(b[k]-x):t);}
export function measureColumn(rows:number[][],c:ColumnConfig){
 const start=(c.operation==='read'?1:5)+c.saeDelayNs,deadlineNs=start+.5,last=columnAt(rows,deadlineNs),v=c.vdd;
 const bit=(r:number[])=>r[5]<.2*v&&r[6]>.8*v?1:r[6]<.2*v&&r[5]>.8*v?0:null;
 const final=rows.at(-1)!,stored=final[1]>.8*v&&final[2]<.2*v?1:final[2]>.8*v&&final[1]<.2*v?0:null,readBit=bit(last),expected=c.operation==='read'?c.initial:c.data;
 const sense=columnAt(rows,start);return{readBit,expected,stored,passed:stored===expected&&readBit===expected,deadlineNs,bitlineAtSenseMv:(sense[3]-sense[4])*1000};
}

export function makeColumnNetlist(...args:Parameters<typeof buildmakeColumnNetlist>){return instrumentCourseMos(buildmakeColumnNetlist(...args),'tran');}
