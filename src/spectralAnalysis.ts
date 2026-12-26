import { fftPower } from './fft.ts';
import { sampleAt } from './workbenchWaveforms.ts';
import type { WavePoint } from './workbenchWaveforms.ts';

export type SpectrumWindow = 'rect'|'hann';
export type SpectrumConfig = {
 sampleRate:number;
 fundamental:number;
 window:SpectrumWindow;
 harmonics:number;
 bandwidth:number;
 fullScalePeak:number;
};
export function windowedSpectrum(values:number[],window:SpectrumWindow) {
 if(window!=='rect'&&window!=='hann')throw Error('窗函数无效');
 const n=values.length;
 if(n<2||(n&(n-1))||values.some(v=>!Number.isFinite(v)))throw Error('FFT 需要有限数值和 2 的幂次长度');
 const mean=values.reduce((a,b)=>a+b,0)/n;
 const weights=values.map((_,i)=>window==='hann'?.5-.5*Math.cos(2*Math.PI*i/n):1);
 const coherentGain=weights.reduce((a,b)=>a+b,0)/n;
 const meanSquareWindow=weights.reduce((a,b)=>a+b*b,0)/n;
 const enbw=meanSquareWindow/coherentGain**2;
 const powers=fftPower(values.map((v,i)=>(v-mean)*weights[i])).map(p=>p/coherentGain**2);
 const rms=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/n);
 return {powers,mean,rms,coherentGain,enbw};
}

export function resampleWave(points:WavePoint[],start:number,stop:number,count:number) {
 if(!Number.isInteger(count)||count<64||count>16384||(count&(count-1)))throw Error('FFT 点数需为 64–16384 之间的 2 的幂');
 if(points.length<2||!Number.isFinite(start)||!Number.isFinite(stop)||start>=stop)throw Error('FFT 时间范围无效');
 // Timestamps define the search index. Only amplitudes in the selected interval
 // and the neighbours actually used for interpolation must be valid.
 if(points.some((p,i)=>!Number.isFinite(p.x)||(i>0&&p.x<=points[i-1].x)))throw Error('FFT 需要严格递增的原始时间轴');
 if(start<points[0].x||stop>points.at(-1)!.x)throw Error('FFT 窗口超出原始波形');
 const sampleRate=count/(stop-start),step=1/sampleRate;
 if(!Number.isFinite(sampleRate)||!(step>0))throw Error('FFT 时间范围无效');
 let largestGap=0;
 for(let i=0;i<points.length;i++){
  const p=points[i];
  if(p.x>=start&&p.x<=stop&&!Number.isFinite(p.y))throw Error('FFT 窗口内需要连续有效的原始波形');
  if(i&&p.x>start&&points[i-1].x<stop)largestGap=Math.max(largestGap,p.x-points[i-1].x);
 }
 const values=Array.from({length:count},(_,i)=>{
  const y=sampleAt(points,start+i*step);
  if(y===null||!Number.isFinite(y))throw Error('FFT 边界插值需要有效的相邻样本，请调整窗口');
  return y;
 });
 return {values,sampleRate,largestGap,step};
}

export function analyzeSpectrum(values:number[],config:SpectrumConfig) {
 const {sampleRate:fs,fundamental:f0,bandwidth,fullScalePeak,harmonics}=config;
 if(!Number.isFinite(fs)||fs<=0||!Number.isFinite(f0)||f0<=0||f0>=fs/2||
  !Number.isFinite(bandwidth)||bandwidth<f0||bandwidth>fs/2||
  !Number.isFinite(fullScalePeak)||fullScalePeak<=0||!Number.isInteger(harmonics)||harmonics<2||harmonics>20)throw Error('请检查采样率、基波、积分带宽、满量程半幅和谐波阶数');
 const result=windowedSpectrum(values,config.window),n=values.length,binWidth=fs/n;
 const toneBin=f0/binWidth,center=Math.round(toneBin),coherent=Math.abs(toneBin-center)<1e-6;
 const width=config.window==='hann'?1:0,lastBin=Math.min(n/2,Math.floor(bandwidth/binWidth+1e-9));
 const warnings:string[]=[];
 if(!coherent)warnings.push('记录内基波周期数为非整数；FFT 可观察泄漏，标量指标需要相干窗口');
 if(center-width<1||center+width>lastBin)warnings.push('基波主瓣触及 DC 或积分带宽边界');
 const metricValid=coherent&&center-width>=1&&center+width<=lastBin;
 const bins=(at:number)=>Array.from({length:2*width+1},(_,i)=>at-width+i).filter(k=>k>=1&&k<=lastBin);
 const fundamentalBins=new Set(bins(center)),used=new Set(fundamentalBins);
 const components:{order:number;frequency:number;power:number|null;message:string}[]=[];
 let resolvable=true;
 for(let order=2;order<=harmonics;order++) {
  const folded=Math.abs(((order*f0+fs/2)%fs+fs)%fs-fs/2);
  const at=Math.round(folded/binWidth);
  if(folded>bandwidth+binWidth*1e-7)continue;
  const group=bins(at);
  const overlaps=at===0||at-width<1||at+width>lastBin||group.some(k=>used.has(k));
  if(overlaps) {
   resolvable=false;
   components.push({order,frequency:folded,power:null,message:'折叠后与 DC、其他分量或带宽边界重合'});
   continue;
  }
  group.forEach(k=>used.add(k));
  components.push({order,frequency:folded,power:group.reduce((p,k)=>p+result.powers[k]/result.enbw,0),message:''});
 }
 const signal=fundamentalBins.size?[...fundamentalBins].reduce((p,k)=>p+result.powers[k]/result.enbw,0):0;
 let noiseDistortion=0,noise=0;
 for(let k=1;k<=lastBin;k++){
  if(!fundamentalBins.has(k))noiseDistortion+=result.powers[k]/result.enbw;
  if(!used.has(k))noise+=result.powers[k]/result.enbw;
 }
 const distortion=components.reduce((p,c)=>p+(c.power??0),0);
 let spur=0;
 for(let k=1;k<=lastBin;k++)if(!fundamentalBins.has(k)){
  const group=bins(k).filter(j=>!fundamentalBins.has(j));
  spur=Math.max(spur,group.reduce((p,j)=>p+result.powers[j]/result.enbw,0));
 }
 const meanSquare=values.reduce((sum,v)=>sum+v*v,0)/n;
 const numericalFloor=(32*Number.EPSILON*Math.log2(n))**2*meanSquare;
 const ratio=(a:number,b:number)=>a>numericalFloor&&b>numericalFloor?10*Math.log10(a/b):null;
 const sndr=metricValid?ratio(signal,noiseDistortion):null;
 const snr=metricValid&&resolvable?ratio(signal,noise):null;
 const thd=metricValid&&resolvable?ratio(distortion,signal):null;
 const sfdr=metricValid?ratio(signal,spur):null;
 const fullScalePower=fullScalePeak**2/2,signalDbfs=ratio(signal,fullScalePower);
 const enob=sndr===null?null:(sndr-1.76)/6.02;
 const fullScaleEnob=sndr===null||signalDbfs===null?null:(sndr-signalDbfs-1.76)/6.02;
 if(!resolvable)warnings.push('部分谐波折叠后不可独立分辨，SNR 与 THD 暂不可判定');
 if(metricValid&&signal>numericalFloor&&resolvable&&noise<=numericalFloor)warnings.push('噪声功率接近浮点舍入量级，SNR 未分辨');
 if(metricValid&&signal>numericalFloor&&resolvable&&distortion<=numericalFloor)warnings.push('指定谐波功率接近浮点舍入量级，THD 未分辨');
 return {...result,config,n,binWidth,coherent,toneBin,components,signal,noise,distortion,noiseDistortion,
  sndr,snr,thd,sfdr,enob,fullScaleEnob,signalDbfs,numericalFloor,warnings};
}

export function spectrumCsv(result:ReturnType<typeof analyzeSpectrum>) {
 const {config:c}=result;
 const meta={...c,n:result.n,binWidth:result.binWidth,coherent:result.coherent,coherentGain:result.coherentGain,enbw:result.enbw,
  snr:result.snr,sndr:result.sndr,thd:result.thd,sfdr:result.sfdr,enob:result.enob,fullScaleEnob:result.fullScaleEnob,numericalFloor:result.numericalFloor,warnings:result.warnings};
 return '# '+JSON.stringify(meta)+'\nbin,frequency,power_CG_corrected,PSD\n'+result.powers.map((p,k)=>[k,k*result.binWidth,p,p/(result.enbw*result.binWidth)].join(',')).join('\n');
}
