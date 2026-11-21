import type { Analysis } from './schematic.ts';
export type MonteRule={id:string;target:string;parameter:'variable'|'vto'|'kp';distribution:'normal'|'uniform';scope:'shared'|'local';spread:string;scale?:'relative'|'absolute'};
export type MonteCarloConfig={version:1;enabled:boolean;count:number;seed:number;rules:MonteRule[];assignments:{outputId:string;analysis:Analysis['kind']}[]};
export const defaultMonteCarlo=():MonteCarloConfig=>({version:1,enabled:false,count:50,seed:7,rules:[],assignments:[]});
export function validateMonteCarlo(raw:unknown):MonteCarloConfig{
 const r=raw as MonteCarloConfig;if(!r||r.version!==1||typeof r.enabled!=='boolean'||!Number.isInteger(r.count)||r.count<2||r.count>1000||!Number.isInteger(r.seed)||r.seed<0||r.seed>4294967295||!Array.isArray(r.rules)||r.rules.length>16||!Array.isArray(r.assignments)||r.assignments.length>12)throw Error('蒙特卡洛配置无效：2–1000 样本、32 位非负整数种子、最多 16 条扰动规则');
 const ids=new Set<string>(),outputs=new Set<string>();
 const rules=r.rules.map(q=>{if(!q||typeof q.id!=='string'||!/^[-\w]{1,80}$/.test(q.id)||ids.has(q.id)||typeof q.target!=='string'||q.target.length>200||!['variable','vto','kp'].includes(q.parameter)||!['normal','uniform'].includes(q.distribution)||!['shared','local'].includes(q.scope)||typeof q.spread!=='string'||q.spread.length>40||q.scale!==undefined&&!['relative','absolute'].includes(q.scale)||q.parameter==='variable'&&q.scope!=='shared')throw Error('蒙特卡洛扰动规则无效或 ID 重复');ids.add(q.id);return{id:q.id,target:q.target,parameter:q.parameter,distribution:q.distribution,scope:q.scope,spread:q.spread,scale:q.scale??(q.parameter==='vto'?'absolute':'relative')};});
 const assignments=r.assignments.map(q=>{if(!q||typeof q.outputId!=='string'||q.outputId.length>80||outputs.has(q.outputId)||!['op','dc','ac','tran'].includes(q.analysis))throw Error('蒙特卡洛指标归属分析无效或重复');outputs.add(q.outputId);return{outputId:q.outputId,analysis:q.analysis};});
 return{version:1,enabled:r.enabled,count:r.count,seed:r.seed,rules,assignments};
}
