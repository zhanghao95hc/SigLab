import { instrumentCourseMos } from './courseMos.ts';
import type { Params } from './models.ts';
import { validateParams } from './models.ts';
export function digitalDevices(p:Params) {
  const n=p.wn,q=n*p.ratio;
  const d=(id:string,type:'NMOS'|'PMOS',drain:string,gate:string,source:string,w:number,x:number,y:number)=>({id,type,d:drain,g:gate,s:source,b:type==='PMOS'?'vdd':'0',w,x,y,role:type==='PMOS'?'上拉网络':'下拉网络',detail:'L=1 μm；体端固定电源轨。'});
  if(p.gate===0) return [d('MP','PMOS','y','a','vdd',q,330,190),d('MN','NMOS','y','a','0',n,330,430)];
  if(p.gate===1) return [d('MPA','PMOS','y','a','vdd',q,240,190),d('MPB','PMOS','y','b','vdd',q,510,190),d('MNA','NMOS','y','a','x',n,380,380),d('MNB','NMOS','x','b','0',n,380,500)];
  return [d('MPA','PMOS','x','a','vdd',q,380,150),d('MPB','PMOS','y','b','x',q,380,270),d('MNA','NMOS','y','a','0',n,240,460),d('MNB','NMOS','y','b','0',n,510,460)];
}
function buildmakeDigitalNetlist(input:Params,stepPs=2) {
  const p=validateParams('digital',input); if(![1,2].includes(stepPs)) throw new Error('步长只能是 1 或 2 ps');
  const devices=digitalDevices(p).map(d=>`${d.id} ${d.d} ${d.g} ${d.s} ${d.b} ${d.type==='NMOS'?'NMOD':'PMOD'} W=${d.w}u L=1u`).join('\n');
  return `Digital CMOS gate - teaching LEVEL 1\n.model NMOD NMOS LEVEL=1 VTO=.4 KP=200u LAMBDA=.02 GAMMA=0\n.model PMOD PMOS LEVEL=1 VTO=-.4 KP=100u LAMBDA=.02 GAMMA=0\nVDD vdd 0 ${p.vdd}\nVIN a 0 PWL(0 0 1n 0 ${1+p.slew}n ${p.vdd} 4n ${p.vdd} ${4+p.slew}n 0 10n 0)\nVB b 0 ${p.gate===1?p.vdd:0}\n${devices}\nCL y 0 ${p.load}f\n${p.gate?'CX x 0 5f\n':''}.options reltol=1e-5 abstol=1e-12 vntol=1e-7\n.control\nset wr_singlescale\nset wr_vecnames\ntran ${stepPs}p 10n 0 ${stepPs}p\nlet delivered=-i(VDD)\nwrdata digital-tran.dat v(a) v(b) v(y) delivered\ndc VIN 0 ${p.vdd} ${p.vdd/300}\nwrdata digital-dc.dat v(y)\nquit\n.endc\n.end\n`;
}

export function makeDigitalNetlist(...args:Parameters<typeof buildmakeDigitalNetlist>){return instrumentCourseMos(buildmakeDigitalNetlist(...args),'tran');}
