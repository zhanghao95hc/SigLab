import type { Params } from './models.ts';
import { foldedDefaults } from './foldedSchema.ts';
import { foldedBias } from './folded.ts';
export type BiasKind='vbp'|'vbpc'|'vbnc';
export type BiasConfig={kind:BiasKind;mode:'diode'|'replica';scale:number;lambda:number;gamma:number;drainOffset:number;sourceOffset:number;wrongBody:boolean};
export const biasDefaults:BiasConfig={kind:'vbnc',mode:'diode',scale:.5,lambda:.04,gamma:.4,drainOffset:0,sourceOffset:0,wrongBody:false};
export const biasSource='https://bmurmann.github.io/COCOA/contents/partI/partI.5.html';
export function validateBiasConfig(input:unknown):BiasConfig {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('偏置产生实验参数无效');
  const c={...biasDefaults,...input} as BiasConfig;
  if(Object.keys(input).some(k=>!Object.hasOwn(biasDefaults,k)))throw new Error('偏置实验存在未知参数');
  if(!['vbp','vbpc','vbnc'].includes(c.kind)||!['diode','replica'].includes(c.mode)||typeof c.wrongBody!=='boolean')throw new Error('偏置类型无效');
  for(const [key,lo,hi] of [['scale',.25,2],['lambda',0,.1],['gamma',0,.6],['drainOffset',-.4,.4],['sourceOffset',-.1,.1]] as const) {
    if(typeof c[key]!=='number'||!Number.isFinite(c[key])||c[key]<lo||c[key]>hi)throw new Error('偏置参数 '+key+' 越界');
  }
  if(c.kind==='vbp'&&c.sourceOffset>0)throw new Error('VBP 主管源端不应高于 VDD');
  return c;
}
export function biasSpec(kind:BiasKind) {
  const p=foldedDefaults,b=foldedBias(p),pmos=kind!=='vbnc';
  const source=kind==='vbp'?p.vdd:kind==='vbpc'?b.fx:b.ns;
  const drain=kind==='vbp'?b.fx:p.cmref, bulk=pmos?p.vdd:0;
  const width=kind==='vbp'?b.wtop:kind==='vbpc'?b.wpc:b.wnc, current=(kind==='vbp'?p.branch:b.fold)*1e-6;
  return {kind,pmos,source,drain,bulk,width,current,kp:pmos?100e-6:200e-6,main:kind==='vbp'?'MPBL / MPBR':kind==='vbpc'?'MPCL / MPCR':'MNCL / MNCR',vdd:p.vdd};
}
export function biasThreshold(source:number,bulk:number,pmos:boolean,gamma:number) {
  const reverse=Math.max(0,pmos?bulk-source:source-bulk);
  return .45+gamma*(Math.sqrt(.6+reverse)-Math.sqrt(.6));
}
export function biasCurrent(gate:number,source:number,drain:number,bulk:number,width:number,pmos:boolean,lambda:number,gamma:number) {
  const ov=(pmos?source-gate:gate-source)-biasThreshold(source,bulk,pmos,gamma),vds=pmos?source-drain:drain-source;
  if(ov<=0||vds<=0)return 0;
  return (pmos?100e-6:200e-6)*width*(vds<ov?ov*vds-vds*vds/2:ov*ov/2)*(1+lambda*vds);
}
export function biasAnalysis(c:BiasConfig) {
  const s=biasSpec(c.kind),refBulk=c.wrongBody?s.source:s.bulk,vt=biasThreshold(s.source,refBulk,s.pmos,c.gamma);
  let lo=0,hi=2;
  for(let i=0;i<70;i++){const ov=(lo+hi)/2,vds=c.mode==='diode'?vt+ov:Math.abs(s.drain-s.source);const id=.5*s.kp*s.width*c.scale*ov*ov*(1+c.lambda*vds);if(id>s.current*c.scale)hi=ov;else lo=ov;}
  const ov=(lo+hi)/2,gate=s.source+(s.pmos?-1:1)*(vt+ov),refDrain=c.mode==='diode'?gate:s.drain;
  const source=s.source+c.sourceOffset,drain=s.drain+c.drainOffset;
  const current=biasCurrent(gate,source,drain,s.bulk,s.width,s.pmos,c.lambda,c.gamma);
  const mainVT=biasThreshold(source,s.bulk,s.pmos,c.gamma),mainOv=(s.pmos?source-gate:gate-source)-mainVT;
  const resistance=c.kind==='vbp'?0:(s.pmos?s.vdd-s.source:s.source)/(s.current*c.scale);
  return {spec:s,gate,refDrain,refBulk,refCurrent:s.current*c.scale,refWidth:s.width*c.scale,refOv:ov,refVT:vt,source,drain,current,mainVT,mainOv,
    errorPct:100*(current/s.current-1),resistance,refMargin:Math.abs(refDrain-s.source)-ov,mainMargin:Math.abs(drain-source)-mainOv};
}
export type GeneratedBiasMode='ideal'|'generated';
export function validateGeneratedBiasMode(input:unknown):GeneratedBiasMode {
  if(input===undefined)return 'ideal';
  if(input!=='ideal'&&input!=='generated')throw new Error('偏置产生方式无效');return input;
}
/** Real 3-MOS + 2-R generation, with external ideal reference currents; no gate voltage source. */
export function generatedBiasCircuit(p:Params) {
  const b=foldedBias(p),i=50e-6;
  return `* Bias generation: reference currents are external; lambda/body assumptions follow main models.
IBP vbp 0 ${i}
MBPREF vbp vbp VDD VDD PCH W=${b.wtop*i/(p.branch*1e-6)}u L=1u
RPC VDD psrc ${(p.vdd-b.fx)/i}
MPCREF vbpc vbpc psrc VDD PCH W=${b.wpc*i/(b.fold*1e-6)}u L=1u
IPC vbpc 0 ${i}
INC VDD vbnc ${i}
MNCREF vbnc vbnc nsrc 0 NCH W=${b.wnc*i/(b.fold*1e-6)}u L=1u
RNC nsrc 0 ${b.ns/i}`;
}
