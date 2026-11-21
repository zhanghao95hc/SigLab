import { gaussian,rng } from './models.ts';
import { analyzeSpectrum } from './spectralAnalysis.ts';
export const projectDefaults={bits:12,fsKHz:100,inputBin:7,aaPoleKHz:1000,jitterPs:0,noiseUv:0,capPf:10,ronKohm:5,acqPct:40,clockMHz:100,dacTauNs:1,refCapPf:100,refRohm:1000,refChargeFc:0,comparatorTauNs:.2,offsetMv:0,bufferWords:256,consumeKHz:100,seed:4718};
export type AcquisitionConfig=typeof projectDefaults;
export const projectFields:{key:keyof AcquisitionConfig;label:string;unit:string;min:number;max:number;group:number;integer?:boolean}[]=[
 {key:'bits',label:'转换位数',unit:'bit',min:8,max:14,integer:true,group:1},{key:'fsKHz',label:'采样速率',unit:'kS/s',min:10,max:1000,group:0},{key:'inputBin',label:'相干输入频点 k',unit:'fin=k·fs/1024',min:1,max:1023,integer:true,group:0},
 {key:'aaPoleKHz',label:'抗混叠 RC 极点',unit:'kHz',min:1,max:10000,group:0},{key:'jitterPs',label:'采样时间抖动',unit:'ps rms',min:0,max:100000,group:0},{key:'noiseUv',label:'附加输入白噪声',unit:'μV rms',min:0,max:5000,group:0},{key:'capPf',label:'采样电容 Cs',unit:'pF',min:1,max:1000,group:0},{key:'ronKohm',label:'采集总电阻',unit:'kΩ',min:.1,max:100,group:0},{key:'acqPct',label:'采集占空比',unit:'%',min:5,max:90,group:0},
 {key:'clockMHz',label:'SAR 控制时钟',unit:'MHz',min:.1,max:500,group:1},{key:'dacTauNs',label:'DAC 建立时间常数',unit:'ns',min:.01,max:1000,group:1},{key:'refCapPf',label:'参考电容',unit:'pF',min:10,max:10000,group:1},{key:'refRohm',label:'参考输出电阻',unit:'Ω',min:1,max:100000,group:1},{key:'refChargeFc',label:'每次试探抽取电荷',unit:'fC',min:0,max:500,group:1},{key:'comparatorTauNs',label:'比较器再生时间常数',unit:'ns',min:.01,max:100,group:1},{key:'offsetMv',label:'比较器输入失调',unit:'mV',min:-10,max:10,group:1},
 {key:'bufferWords',label:'16 位字缓存深度',unit:'字',min:8,max:4096,integer:true,group:2},{key:'consumeKHz',label:'缓存读取速率',unit:'kword/s',min:0,max:2000,group:2},{key:'seed',label:'随机样本种子',unit:'',min:1,max:99999,integer:true,group:2},
];
export function validateAcquisition(raw:unknown):AcquisitionConfig{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('联合项目配置无效');const r=raw as Record<string,unknown>;if(Object.keys(r).some(k=>!Object.hasOwn(projectDefaults,k)))throw Error('联合项目包含未知参数');
 const out={...projectDefaults};for(const f of projectFields){const x=Object.hasOwn(r,f.key)?r[f.key]:out[f.key];if(typeof x!=='number'||!Number.isFinite(x)||x<f.min||x>f.max||(f.integer&&!Number.isInteger(x)))throw Error(f.label+'超出范围');out[f.key]=x;}return out;
}
export type SarJointStep={bit:number;trial:number;target:number;dac:number;reference:number;residual:number;keep:boolean|null;requiredNs:number|null;availableNs:number;wrong:boolean};
export function convertJoint(vin:number,c:AcquisitionConfig,reference=1){
 let code=0,dac=0,unresolved=false;const clockNs=1000/c.clockMHz,refTauNs=c.refRohm*c.refCapPf*.001,steps:SarJointStep[]=[];
 for(let bit=c.bits-1;bit>=0;bit--){
  const trial=code+2**bit;reference=1-(1-reference)*Math.exp(-clockNs/refTauNs);reference=Math.max(0,reference-c.refChargeFc/c.refCapPf*.001);
  const target=trial/2**c.bits*reference;dac=target+(dac-target)*Math.exp(-clockNs/c.dacTauNs);
  const residual=vin+c.offsetMv/1000-dac,availableNs=clockNs*.8,requiredNs=Math.abs(residual)<1e-15?null:Math.max(0,c.comparatorTauNs*Math.log(.5/Math.abs(residual)));
  const keep=requiredNs!==null&&requiredNs<=availableNs?residual>=0:null;unresolved ||= keep===null;
  const idealKeep=vin+c.offsetMv/1000>=trial/2**c.bits;
  steps.push({bit,trial,target,dac,reference,residual,keep,requiredNs,availableNs,wrong:keep!==null&&keep!==idealKeep});
  if(keep)code=trial;reference=1-(1-reference)*Math.exp(-clockNs/refTauNs);
 }
 return{code:unresolved?null:code,steps,reference};
}
export function projectSpectrum(values:number[],bin:number){
 const dynamic=analyzeSpectrum(values,{sampleRate:1,fundamental:bin/values.length,window:'rect',harmonics:5,bandwidth:.5,fullScalePeak:.5});
 return{powers:dynamic.powers,sndr:dynamic.sndr,dynamic};
}
type AcquisitionSample = {sample:number;timeUs:number;input:number;held:number;code:number|null;queue:number;status:string;steps:SarJointStep[]};
type ConversionWord = { sample: AcquisitionSample; completeNs: number; code: number };
type ReadWord = { sample: number; code: number; timeUs: number; tick: number };

function runBuffer(samples: AcquisitionSample[], conversions: ConversionWord[], c: AcquisitionConfig, periodNs: number) {
 const fifo: ConversionWord[] = [], readout: ReadWord[] = [];
 const readPeriod = c.consumeKHz ? 1e6/c.consumeKHz : Infinity;
 let head=0, next=0, lastTick=0, written=0, overflows=0;
 const advanceReads = (time: number) => {
  const due = Math.floor(time/readPeriod + 1e-9);
  for (let tick=lastTick+1; tick<=due && head<fifo.length; tick++) {
   const word=fifo[head++];
   readout.push({sample:word.sample.sample,code:word.code,timeUs:tick*readPeriod/1000,tick});
  }
  lastTick=due;
 };
 const advance = (time: number) => {
  while(next<conversions.length && conversions[next].completeNs<=time+1e-8){
   const word=conversions[next++];
   // On simultaneous read/write the existing FIFO word is read first.
   advanceReads(word.completeNs);
   if(fifo.length-head>=c.bufferWords){word.sample.status='缓存满，丢弃';overflows++;}
   else{fifo.push(word);written++;}
  }
  advanceReads(time);
 };
 for(const sample of samples){
  advance(sample.sample*periodNs);
  sample.queue=fifo.length-head;
 }
 advance(Math.max(samples.length*periodNs, conversions.at(-1)?.completeNs ?? 0));
 return {readout,written,overflows,consumed:readout.length,queue:fifo.length-head};
}

export function runAcquisition(input:AcquisitionConfig){
 const c=validateAcquisition(input),n=1024,fs=c.fsKHz*1000,fin=c.inputBin*fs/n,periodNs=1e9/fs,clockNs=1000/c.clockMHz,conversionNs=(2*c.bits+2)*clockNs;
 const acqNs=periodNs*c.acqPct/100,alpha=Math.exp(-acqNs/(c.ronKohm*c.capPf)),gain=1/Math.hypot(1,fin/(c.aaPoleKHz*1000)),phase=-Math.atan(fin/(c.aaPoleKHz*1000));
 const omega=2*Math.PI*c.inputBin/n,denom=1-2*alpha*Math.cos(omega)+alpha*alpha,rcGain=(1-alpha)/Math.sqrt(denom),rcPhase=-Math.atan2(alpha*Math.sin(omega),1-alpha*Math.cos(omega));
 const random=rng(c.seed),thermalV=Math.sqrt(1.380649e-23*300/(c.capPf*1e-12)),frontV=c.noiseUv*1e-6;
 const noiseV=Math.sqrt(thermalV**2+frontV**2*(1-alpha)/(1+alpha)),thermalInnovation=thermalV*Math.sqrt(-Math.expm1(-2*acqNs/(c.ronKohm*c.capPf)));
 const refTauNs=c.refRohm*c.refCapPf*.001;
 let held=.5+.45*gain*rcGain*Math.sin(-513*omega+phase+rcPhase)+gaussian(random)*noiseV,reference=1,nextAvailable=-Infinity,busy=0,unresolved=0,wrongBits=0;
 const samples:AcquisitionSample[]=[],conversions:ConversionWord[]=[],firstSteps:SarJointStep[]=[];
 // Warm up independent physical recurrences. FFT observations start after the discarded transient.
 for(let i=-512;i<n;i++){
  const t=i*periodNs,jitter=gaussian(random)*c.jitterPs*1e-12;
  const v=.5+.45*gain*Math.sin(omega*i+phase+2*Math.PI*fin*jitter),noisy=v+gaussian(random)*frontV;
  const innovation=gaussian(random)*thermalInnovation;
  let code:number|null=null,status='有效';let steps:SarJointStep[]=[];
  if(t<nextAvailable-1e-8){status='控制器忙';if(i>=0)busy++;}
  else{
   held=alpha*held+(1-alpha)*noisy+innovation;
   reference=1-(1-reference)*Math.exp(-(Math.max(0,t-nextAvailable)+acqNs)/refTauNs);
   const converted=convertJoint(held,c,reference);
   code=converted.code;steps=converted.steps;nextAvailable=t+acqNs+conversionNs;
   reference=1-(1-converted.reference)*Math.exp(-2*clockNs/refTauNs);
   if(code===null){status='判决未决';if(i>=0)unresolved++;}
  }
  if(i<0)continue;
  if(!firstSteps.length&&steps.length)firstSteps.push(...steps);
  wrongBits+=steps.filter(s=>s.wrong).length;
  const sample={sample:i,timeUs:i*periodNs/1000,input:v,held,code,queue:0,status,steps};
  samples.push(sample);
  if(code!==null)conversions.push({sample,completeNs:nextAvailable,code});
 }
 const buffer=runBuffer(samples,conversions,c,periodNs);
 const aliasBin=Math.min(c.inputBin,n-c.inputBin),complete=busy===0&&unresolved===0;
 const fft=complete&&aliasBin<n/2?projectSpectrum(conversions.map(word=>word.code/2**c.bits),aliasBin):{powers:[],sndr:null};
 const fifoComplete=buffer.readout.length===n&&buffer.readout.every((word,i)=>word.sample===i && word.tick===buffer.readout[0].tick+i);
 const fifoSpectrum=fifoComplete&&aliasBin<n/2?projectSpectrum(buffer.readout.map(word=>word.code/2**c.bits),aliasBin):{powers:[],sndr:null};
 const jitterLimit=c.jitterPs>0?-20*Math.log10(2*Math.PI*fin*c.jitterPs*1e-12):null;
 return{config:c,samples,steps:firstSteps,powers:fft.powers,sndr:fft.sndr,enob:fft.sndr!==null?(fft.sndr-1.76)/6.02:null,
  fifoSpectrum,fin,aliasHz:aliasBin*fs/n,filterGain:gain,rcGain,thermalV,noiseV,jitterLimit,conversionNs,acqNs,periodNs,maxRateKHz:1e6/(acqNs+conversionNs),busy,unresolved,wrongBits,...buffer};
}
