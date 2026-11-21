import { schematicExample } from './schematic.ts';
import { defaultExperiment } from './workbenchExperiment.ts';
import { defaultOutput } from './workbenchWaveforms.ts';
import { advancedSchematicExample, scIntegratorWorkbenchSetup } from './schematicExamples.ts';
import { sramArrayWorkbenchSetup } from './sramArrayWorkbench.ts';
import type { CalcDefinition } from './waveCalculationSpec.ts';

export const calculatorExamples={
 rc:{title:'RC 带宽',detail:'取 V(OUT) / V(IN)，在增益曲线上找到低频参考下降 3 dB 的首个频点。'},
 sram:{title:'SRAM 读周期位线差分',detail:'首读地址 00 存 0。WLP 打开后，在 SAE 上升沿前 50 ps 读出 SBLB − SBL。'},
 sc:{title:'开关电容积分相末建立误差',detail:'第 2 个 φ2 下降沿前 50 ns，对照虚地误差和实际输出相对理想步进的偏差。'},
};
export type CalculatorExample=keyof typeof calculatorExamples;
export function calculatorExample(id:CalculatorExample){
 const graph=id==='rc'?schematicExample('rc'):advancedSchematicExample(id==='sram'?'sram-array':'sc-integrator');
 if(id==='rc'){
  graph.analysis={...graph.analysis,kind:'ac',start:'1',stop:'10meg',points:'100'};
  for(const [device,name] of [['V1','IN'],['C1','OUT']])graph.labels!.push({id:'label_'+name,name,anchor:{device,pin:'p'},dx:18,dy:-18});
 }
 const setup=id==='rc'?defaultExperiment(graph):id==='sram'?sramArrayWorkbenchSetup(graph):scIntegratorWorkbenchSetup(graph);
 const base:CalcDefinition={id:'calc-'+id,name:calculatorExamples[id].title,formula:'',analysis:id==='rc'?'ac':'tran',projection:'real',metric:'last',level:'0'};
 if(id==='rc'){
  setup.outputs=[defaultOutput('IN','input'),defaultOutput('OUT','output')];
  setup.calculations=[{...base,formula:'V(OUT) / V(IN)',projection:'db',metric:'bandwidth'}];
 }else if(id==='sram'){
  setup.calculations=[{...base,formula:'V(SBLB) - V(SBL)',lower:'250m',window:setup.outputs.find(o=>o.id==='sram-bl-diff')!.window}];
 }else{
  const window=setup.outputs.find(o=>o.id==='sc-residual')!.window;
  setup.calculations=[
   {...base,name:'φ2 相末虚地误差',formula:'V(SUM) - V(VCM)',upper:'1.5m',metric:'endError',window},
   {...base,id:'calc-sc-output',name:'φ2 相末输出步进误差',formula:'V(OUT)',upper:'400u',metric:'endError',reference:'sc-step',window},
  ];
 }
 return {graph,setup};
}

