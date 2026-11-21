import { validateParams } from './models.ts';
import type { Params } from './models.ts';
import { instrumentCourseMos } from './courseMos.ts';
export type CourseReferenceKind='device'|'bias'|'folded-reference';
export function validateCourseReferenceKind(raw:unknown):CourseReferenceKind{
 if(raw!=='device'&&raw!=='bias'&&raw!=='folded-reference')throw Error('未知课程 MOS 参考电路');return raw;
}
export function makeCourseReference(kind:CourseReferenceKind,input:unknown){
 const p:Params=validateParams(kind==='folded-reference'?'folded':kind,input);
 let circuit:string;
 if(kind==='device')circuit=`VGS gate 0 ${p.vgs}\nVDS drain 0 ${p.vds}\nM1 drain gate 0 0 N W=${p.width}u L=1u`;
 else if(kind==='folded-reference'){
  const wn=2*50e-6/(200e-6*p.ov*p.ov);
  circuit=`VDD vdd 0 ${p.vdd}\nIRN vdd vn 50u\nIRP vp 0 50u\nMRN vn vn 0 0 N W=${wn}u L=1u\nMRP vp vp vdd vdd P W=${2*wn}u L=1u`;
 }else{
  const w=p.tail/(200*p.ov*p.ov);
  circuit=`VDD vdd 0 1.8\nVIP vip 0 ${p.vcm+p.vdiff/2000}\nVIN vin 0 ${p.vcm-p.vdiff/2000}\nVBN vbn 0 ${.45+p.ov}\nM1 left vip tail 0 N W=${w}u L=1u\nM2 out vin tail 0 N W=${w}u L=1u\nM3 left left vdd vdd P W=${2*w}u L=1u\nM4 out left vdd vdd P W=${2*w*(1+p.mismatch/100)}u L=1u\nM5 tail vbn 0 0 N W=${2*w}u L=1u\nRLOAD out 0 1t`;
 }
 return instrumentCourseMos(`Signal Lab course MOS reference ${kind}\n* Bounded generated reference, LEVEL=1; nf=1 and m=1.\n${circuit}\n.model N NMOS(LEVEL=1 VTO=.45 KP=200u LAMBDA=${kind==='device'?p.lambda:0} GAMMA=0)\n.model P PMOS(LEVEL=1 VTO=-.45 KP=100u LAMBDA=0 GAMMA=0)\n.options reltol=1e-7 abstol=1e-14\n.control\nset noaskquit\nset wr_singlescale\nset wr_vecnames\nop\nquit\n.endc\n.end\n`);
}
