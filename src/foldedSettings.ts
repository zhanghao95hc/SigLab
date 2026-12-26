// Shared by saved course experiments and the simulation pages.
export type PerformanceMode='ac'|'offset'|'noise'|'transient'|'icmr';
export type PerformanceConfig={version:1;mode:PerformanceMode;mismatchPct:number;vtoOffsetMv:number;temperatureC:number;fStart:number;fStop:number;points:number;kfN:number;kfP:number;stepMv:number};
export const defaultPerformanceConfig:PerformanceConfig={version:1,mode:'ac',mismatchPct:1,vtoOffsetMv:0,temperatureC:27,fStart:1,fStop:1e8,points:40,kfN:0,kfP:0,stepMv:10};
export function validatePerformanceConfig(raw:unknown):PerformanceConfig{
 const r=raw as PerformanceConfig;if(!r||r.version!==1||!['ac','offset','noise','transient','icmr'].includes(r.mode))throw Error('全差分性能测试配置无效');
 const c={...defaultPerformanceConfig,mode:r.mode};for(const[key,min,max]of [['mismatchPct',-5,5],['vtoOffsetMv',-10,10],['temperatureC',-55,150],['fStart',1e-3,1e9],['fStop',1e-2,1e10],['points',1,100],['kfN',0,1e-18],['kfP',0,1e-18],['stepMv',-200,200]]as const){const v=r[key];if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('性能测试参数超出范围：'+key);c[key]=v;}
 if(c.fStart>=c.fStop||!Number.isInteger(c.points)||Math.ceil(Math.log10(c.fStop/c.fStart)*c.points)>2000||Math.abs(c.stepMv)<1)throw Error('频率范围 / 点数不合法，或差分阶跃小于 1 mV');return c;
}

export const offsetMonteKey = 'folded-offset-monte-v1';
export const offsetMonteIdPrefix = 'course-offset-';
export type OffsetMonteConfig = { version: 1; count: number; seed: number; sigmaMv: number; limitMv: number };
export const offsetMonteDefaults: OffsetMonteConfig = { version:1, count:50, seed:7, sigmaMv:3, limitMv:5 };
export const offsetMonteFields = [
 {key:'count', label:'失调样本数', min:8, max:100, integer:true},
 {key:'seed', label:'失调随机种子', min:0, max:4294967295, integer:true},
 {key:'sigmaMv', label:'单管 σVTO / mV', min:0, max:15, integer:false},
 {key:'limitMv', label:'失调限值 |VOS| / mV', min:.1, max:20, integer:false},
] as const;

export function validateOffsetMonte(raw: unknown): OffsetMonteConfig {
 const input = raw as OffsetMonteConfig;
 if (input?.version !== 1) throw Error('失调蒙特卡洛配置版本无效');
 const config = {...offsetMonteDefaults};
 for (const {key,label,min,max,integer} of offsetMonteFields) {
  const value = input[key];
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw Error(`${label}超出范围`);
  config[key] = value;
 }
 return config;
}
