import { mosDesignFields,validateMosDesign } from './mosDesign.ts';
import type { MosDesign } from './mosDesign.ts';
export function matchPowerDesign(base:MosDesign,measuredMw:number,targetMw:number){
 if(!Number.isFinite(measuredMw)||measuredMw<=0||!Number.isFinite(targetMw)||targetMw<.02||targetMw>5)throw Error('目标功耗应为 0.02–5 mW，且基准电流须有效');
 const scale=targetMw/measuredMw,next={...base};
 for(const f of mosDesignFields.filter(f=>f.key.startsWith('w'))){const x=base[f.key]*scale;if(x<f.min||x>f.max)throw Error(`目标功耗需要 ${f.label}=${x.toFixed(3)} μm，超出 ${f.min}–${f.max} μm；请调整目标或基准尺寸。`);next[f.key]=x;}
 return{design:validateMosDesign(next),scale};
}
export function validateFairPower(raw:unknown){if(typeof raw!=='number'||!Number.isFinite(raw)||raw<.02||raw>5)throw Error('同功耗目标应为 0.02–5 mW');return raw;}
