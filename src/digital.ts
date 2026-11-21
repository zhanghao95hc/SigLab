import type { CourseMosSnapshot } from './courseMos.ts';
import type { Params } from './models.ts';
import { timingEdges } from './workbenchTiming.ts';
export const gateNames = ['CMOS 反相器', '二输入 NAND', '二输入 NOR'];
export function logicValue(gate:number,a:number,b:number) { return gate === 0 ? 1-a : gate === 1 ? 1-(a&b) : 1-(a|b); }
export function digitalModel(p:Params) {
  const rn = 1/(200e-6*p.wn*(p.vdd-.4)), rp=1/(100e-6*p.wn*p.ratio*(p.vdd-.4));
  const tauFall = rn*(p.gate===1?2:1)*p.load*1e-6, tauRise=rp*(p.gate===2?2:1)*p.load*1e-6;
  const phl=Math.LN2*tauFall, plh=Math.LN2*tauRise;
  const setup=p.clock+p.skew-.05-.15-p.logic-.12, hold=.06+p.minlogic-p.skew-.05-.08;
  const minPeriod=.15+p.logic+.12+.05-p.skew;
  return { phl,plh,tauFall,tauRise,powerUw:p.activity*p.load*p.vdd**2/p.clock,energyPj:p.load*p.vdd**2*.001,
    setup,hold,minPeriod,fmax:minPeriod>0?1000/minPeriod:null,frequency:1000/p.clock,
    output:logicValue(p.gate,p.a,p.b),vm:(Math.sqrt(100e-6*p.wn*p.ratio)*(p.vdd-.4)+Math.sqrt(200e-6*p.wn)*.4)/(Math.sqrt(200e-6*p.wn)+Math.sqrt(100e-6*p.wn*p.ratio)) };
}
export function digitalChallenge(p:Params) {
  const m=digitalModel(p), checks=[
    {label:'阶跃 RC 的最坏门延迟 ≤ 0.25 ns',value:Math.max(m.phl,m.plh).toFixed(3)+' ns',pass:Math.max(m.phl,m.plh)<=.25},
    {label:'外接负载动态功耗 ≤ 30 μW',value:m.powerUw.toFixed(2)+' μW',pass:m.powerUw<=30},
    {label:'setup 裕量 ≥ 0.10 ns',value:m.setup.toFixed(3)+' ns',pass:m.setup>=.1},
    {label:'hold 裕量 ≥ 0.05 ns',value:m.hold.toFixed(3)+' ns',pass:m.hold>=.05},
  ]; return {checks,pass:checks.every(c=>c.pass)};
}
export type DigitalRow=[number,number,number,number,number]; // ns, A, B, Y, delivered supply A
export type DigitalMeasurement={phl:number|null;plh:number|null;rise:number|null;fall:number|null;energyPj:number;peakUa:number};
export type DigitalResult={ measurementWaveform?:number[][]; mosSnapshot?:CourseMosSnapshot;params:Params;waveform:DigitalRow[];vtc:number[][];measurement:DigitalMeasurement;refinementMv:number;log:string;netlist:string;engine:string;at:string};
export function crossing(rows:DigitalRow[],col:number,threshold:number,up:boolean,lo:number,hi:number):number|null {
  return timingEdges({nodes:['signal'],rows:rows.map(row=>[row[0],row[col]]),analysis:{kind:'tran'}},
   {node:'signal',threshold:String(threshold),direction:up?'rising':'falling'}).find(t=>t>=lo&&t<=hi)??null;
}
export function measureDigital(rows:DigitalRow[],p:Params):DigitalMeasurement {
  const inputUp=crossing(rows,1,p.vdd/2,true,1,2),inputDown=crossing(rows,1,p.vdd/2,false,4,5);
  const fall=crossing(rows,3,p.vdd/2,false,1,4),rise=crossing(rows,3,p.vdd/2,true,4,10);
  const f90=crossing(rows,3,.9*p.vdd,false,1,4),f10=crossing(rows,3,.1*p.vdd,false,1,4);
  const r10=crossing(rows,3,.1*p.vdd,true,4,10),r90=crossing(rows,3,.9*p.vdd,true,4,10);
  let energyPj=0; for(let i=1;i<rows.length;i++) energyPj+=p.vdd*(rows[i][4]+rows[i-1][4])/2*(rows[i][0]-rows[i-1][0])*1e3;
  return {phl:fall===null||inputUp===null?null:fall-inputUp,plh:rise===null||inputDown===null?null:rise-inputDown,
    rise:r10===null||r90===null?null:r90-r10,fall:f10===null||f90===null?null:f10-f90,energyPj,peakUa:Math.max(0,...rows.map(r=>r[4]))*1e6};
}
export type ControlCycle={state:string;trial:number;code:number;bit:number|null;cmp:number|null;sample:number;done:number;we:number;explanation:string};
export function sarControlTrace(vin:number):ControlCycle[] {
  const trace:ControlCycle[]=[{state:'IDLE',trial:0,code:0,bit:null,cmp:null,sample:0,done:0,we:0,explanation:'等待启动；WE=0，缓存不写入。'},
    {state:'SAMPLE',trial:0,code:0,bit:null,cmp:null,sample:1,done:0,we:0,explanation:'采样并冻结 Vin；随后逐位转换。'}]; let code=0;
  for(let bit=7;bit>=0;bit--) { const trial=code|(1<<bit),cmp=vin>=trial/256?1:0;
    trace.push({state:'SETTLE',trial,code,bit,cmp:null,sample:0,done:0,we:0,explanation:'置试探位，等待 DAC 建立；本拍不采比较器。'});
    code=cmp?trial:code;
    trace.push({state:'COMPARE',trial,code,bit,cmp,sample:0,done:0,we:0,explanation:`采比较器：${cmp?'保留':'清除'}第 ${bit} 位。`});
  }
  trace.push({state:'DONE',trial:code,code,bit:null,cmp:null,sample:0,done:1,we:0,explanation:'结果寄存器有效，通知缓存；本拍 WE 仍为 0。'},
    {state:'STORE',trial:code,code,bit:null,cmp:null,sample:0,done:1,we:1,explanation:'向缓存发出单拍写使能。固定 ready=1；真实接口还需握手与地址管理。'}); return trace;
}
