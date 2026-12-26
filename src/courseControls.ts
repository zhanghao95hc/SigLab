import { extraControls, type LessonId, type ControlSpec } from './courseSchema.ts';
import { sramControls } from './sramSchema.ts';
import { digitalControls } from './digitalSchema.ts';

export const controls: Record<LessonId, ControlSpec[]> = {
  ...extraControls,
  sram: sramControls,
  digital: digitalControls,
  mos: [
    { key: 'vgs', label: '栅极偏置', symbol: 'VGS', min: .2, max: 1.2, step: .01, unit: 'V', digits: 2 },
    { key: 'rd', label: '漏极电阻', symbol: 'RD', min: 1, max: 30, step: .5, unit: 'kΩ', digits: 1 },
    { key: 'width', label: '晶体管宽度', symbol: 'W', min: 2, max: 60, step: 1, unit: 'μm', digits: 0 },
    { key: 'cl', label: '负载电容', symbol: 'CL', min: .2, max: 10, step: .1, unit: 'pF', digits: 1 },
    { key: 'amplitude', label: '输入幅度', symbol: 'Ain', min: 1, max: 100, step: 1, unit: 'mV', digits: 0 },
  ],
  opamp: [
    { key: 'cc', label: '补偿电容', symbol: 'Cc', min: .2, max: 12, step: .1, unit: 'pF', digits: 1 },
    { key: 'cl', label: '负载电容', symbol: 'CL', min: 1, max: 50, step: 1, unit: 'pF', digits: 0 },
    { key: 'gmb', label: '缓冲器跨导', symbol: 'gmB', min: .005, max: 2, step: .005, unit: 'mS', digits: 3 },
  ],
  sar: [
    { key: 'vin', label: '单次采样电压', symbol: 'Vin', min: 0, max: 1, step: .001, unit: 'V', digits: 3 },
    { key: 'offset', label: '比较器失调', symbol: 'Vos', min: -10, max: 10, step: .5, unit: 'mV', digits: 1 },
    { key: 'mismatch', label: '权重失配', symbol: 'σ', min: 0, max: 2, step: .1, unit: '%', digits: 1 },
    { key: 'noise', label: '采样噪声', symbol: 'rms', min: 0, max: 3, step: .1, unit: 'mV', digits: 1 },
    { key: 'fin', label: '相干频点', symbol: 'k', min: 1, max: 127, step: 2, unit: '', digits: 0 },
  ],
};

export function describeParameter(lesson:LessonId,key:string,value:number){
 const control=controls[lesson].find(c=>c.key===key);
 if(control)return {key,name:control.label,symbol:control.symbol,display:[value,control.unit].filter(s=>s!=='').join(' ')};
 if(lesson==='opamp'&&key==='mode')return {key,name:'补偿方式',symbol:key,display:['Miller','Ahuja'][value]??String(value)};
 if(lesson==='architectures'&&key==='arch')return {key,name:'架构',symbol:key,display:['Flash','SAR','Pipeline'][value]??String(value)};
 return {key,name:key,symbol:key,display:String(value)};
}
