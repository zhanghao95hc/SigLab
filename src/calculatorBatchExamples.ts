import { calculatorExample } from './calculatorExamples.ts';
import { defaultMonteCarlo } from './monteCarloConfig.ts';
import type { PvtBench,PvtPlan } from './workbenchPvt.ts';

export type BatchExampleId='sram'|'sc';
export function calculatorBatchExample(id:BatchExampleId,kind:'sweep'|'monte'){
 const {graph,setup}=calculatorExample(id);
 const sram=id==='sram',name=sram?'wordlineDelay':'transferWidth';
 setup.name=sram?'SRAM 首读 · 位线差分':'开关电容积分器 · φ2 建立';
 setup.variables=[{name,value:sram?'2.2n':'4u',targets:[sram?'VWLP.delay':'VPHI2.width']}];
 setup.sweep={...setup.sweep,enabled:kind==='sweep',target:name,spacing:'list',values:sram?'1.8n,2.2n,2.8n':'50n,100n,4u'};
 if(kind==='monte'){
  const paths=sram?['XCELL00/MAL','XCELL00/MAR']:['XOTA1/MN1','XOTA1/MN2'];
  setup.version=4;
  setup.monteCarlo={...defaultMonteCarlo(),enabled:true,count:12,seed:7,rules:paths.map((target,i)=>({id:'vt'+i,target,parameter:'vto',distribution:'normal',scope:'local',spread:sram?'12m':'2m',scale:'absolute'}))};
 }
 return {graph,setup};
}
export function calculatorPvtExample():PvtPlan{
 const benches:PvtBench[]=(['sram','sc'] as const).map(id=>{
  const {graph,setup}=calculatorBatchExample(id,'sweep'),output={...setup.outputs.find(o=>o.id===(id==='sram'?'sram-bl-diff':'sc-residual'))!};
  if(id==='sram'){output.positive='SBLB';output.negative='SBL';output.label='感测前位线差分';}
  return {name:setup.name,graph,kind:'configured',supply:'VDD',source:'VDD',positive:output.positive,negative:'0',start:'1',stop:'1meg',resolution:'20',kfN:'0',kfP:'0',
   configured:{analysis:graph.analysis,output,order:id==='sram'?'min':'max'},calculations:setup.calculations};
 });
 return {name:'SRAM 与积分器 · 表达式验收',benches,corners:['TT','SS','FF'],voltages:[1.8],temperatures:[27,85]};
}


export function mismatchPvtExample(initialCount=12):PvtPlan{
 const plan=calculatorPvtExample();
 return {...plan,name:initialCount===4?'SRAM 与积分器 · 四样本初筛':'SRAM 与积分器 · PVT × 失配',corners:['TT','SS'],voltages:[1.7,1.8],sampling:{count:initialCount,seed:7},
  benches:plan.benches.map((bench,i)=>({...bench,mismatchRules:calculatorBatchExample(i===0?'sram':'sc','monte').setup.monteCarlo!.rules}))};
}
