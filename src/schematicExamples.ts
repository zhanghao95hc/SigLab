import { newDevice, defaultAnalysis, parseEngineering, pins } from './schematic.ts';
import type { DeviceKind, Schematic, Position, Terminal, CircuitResult } from './schematic.ts';
import { encapsulateDevices, inspectEncapsulation } from './schematicSubcircuits.ts';
import { foldedWorkbenchExample } from './foldedWorkbench.ts';
import { copySelection } from './workbenchEditing.ts';
import { sramArrayTitle, sramArrayWorkbenchExample } from './sramArrayWorkbench.ts';
import { defaultExperiment, withExperimentOutputs } from './workbenchExperiment.ts';
import { defaultOutput, sampleAt } from './workbenchWaveforms.ts';
import { timingEdges } from './workbenchTiming.ts';
import type { TimingWindow } from './workbenchTiming.ts';
import { defaultScIntegratorRoles,roleCapacitance,validateScIntegratorRoles } from './measurementRoles.ts';
import type { ScIntegratorRoles } from './measurementRoles.ts';
const phaseEndMargin = '50n';

export function scIntegratorWorkbenchSetup(graph: Schematic) {
 const window: TimingWindow = {
  mode:'cycle',trigger:{node:'PHI2',direction:'rising',threshold:'0.9'},
  occurrence:2,searchFrom:'0',start:'0',stop:'-'+phaseEndMargin,end:'opposite',
 };
 const residual = {...defaultOutput('SUM','sc-residual'),negative:'VCM',display:'real' as const,window};
 return withExperimentOutputs(defaultExperiment(graph),[
  defaultOutput('OUT','sc-out'),{...defaultOutput('PHI1','sc-phi1'),enabled:false},
  {...defaultOutput('PHI2','sc-phi2'),enabled:false},
  {...residual,label:'φ2 相末虚地误差',measure:'endError',target:{value:'0',band:'',hold:''}},
  {...residual,id:'sc-rms',label:'φ2 相内虚地 RMS',enabled:false,measure:'rms'},
 ]);
}
export const extraExampleNames = ['mirror', 'ota5', 'sc-integrator', 'sc-integrator-dual', 'folded-cascode', 'folded-offset-mc', 'sram-array'] as const;
export type ExtraExampleName = typeof extraExampleNames[number];
export const extraExamples = {
 'sram-array': {
  title:sramArrayTitle, probe:'XLATCH:DOUT',
  summary:'四个真实 6T 单元共用两根字线和两对差分位线。双击模块可查看内部 MOS 原理图。',
  steps:[
   '运行 80 ns 的 TRAN。前四拍向地址 00、01、10、11 依次写入 0、1、1、0，后四拍按相同顺序回读。首轮写入后再验收单元数据。',
   '从 PREB 的低电平预充开始追踪。写入时选中列的三态驱动建立 BL/BLB，行译码只打开一根字线。读出时列复用器把选中的差分位线接到感放，SAE 先开启感测，CAP 再捕获到 DOUT。',
   '在波形与指标中查看「选中列 ΔBL」。默认从第一个读周期的 WLP 上升沿测到 SAE 上升沿前 50 ps；两沿阈值均为 0.9 V。在测量窗口中修改周期序号 1–4 可检查四个读地址。',
   '读辅助将 WLHI 切到 VRA（1.35 V），减小低存储节点的抬升，也会减小感测前的位线差分。写辅助将选中列的 CVDD 切到 VWA（1.15 V），削弱上拉。观察同列未选行和同一行未选列的保持结果。',
   '用下方开关独立切换读写辅助；开关会修改图中的 VRAEN 或 VWAEN。重跑并对比字线、列电源和低存储节点峰值。',
   '开启“弱写入 01”，仅将 01 单元两只访问管的 W 从 1.1 µm 改为 0.35 µm。保持读辅助开启，分别关闭和开启写辅助运行，比较第 2 拍在 CVDD 恢复后的 Q/QB。',
  ],
  note:'使用 LEVEL=1 教学 MOS。地址、数据和时序由 PULSE 测试源提供，辅助低压由独立 DC 电源提供。预充、译码、写驱动、列复用、差分感测、锁存与辅助电源切换均在此图内求解。',
 },
 'sc-integrator-dual': {
  title: '双 OTA 开关电容积分器 · 实例对照', probe: 'CF:p',
  summary: '两个独立的积分器调用同一个 OTA5 定义。X1 把自己的尾管 MN5 单指宽度从 80 µm 覆盖到 160 µm。',
  steps: ['查看 XOTA1 与 X1 的实例属性，核对 MN5.w 的默认值和覆盖值。两套偏置、时钟与电容取相同数值。','运行 TRAN，再点击两个 symbol 的 MN5，比较同一 DC 工作点下的 ID 和 gm。','在波形与指标中添加 OUT 和 OUT_copy1，比较每个 φ2 窗口的建立过程。尾电流变化也会改变器件寄生和直流增益。'],
  note: '两路时钟各由独立源产生，只有参考地相通。开关为受控电阻模型，默认不包含开关注入。底部电荷表对应 OUT。'
 },
 'folded-cascode': {title:'全差分 Folded-Cascode · AC / CMFB',probe:'MPCL:d',summary:'11 管折叠共源共栅核心与 5 管 MOS 共模误差级。观察差模放大、输出共模调节和所有 MOS 的工作点。',steps:['先运行 OP，检查 OUTP / OUTN 共模与参考 CMREF=1.65 V 的误差，并点击 MOS 检查 gm、VDSAT 和饱和余量。','VOS 浮置差分源与两只相同的 10 MΩ 测试电阻保持 (VIP+VIN)/2=1.2 V，AC 差分输入为 1 V。','OUTP−OUTN 除以 VIP−VIN 得到全差分电压增益；运行启用分析查看 AC 增益和 −3 dB 带宽。','RSP/RSN 检测输出平均值，五管 EA 改变 VBN，调节底部电流支路。CEA 为共模环路负载；这是教学示例，需另做共模环路稳定性设计。'],note:'VBT、VBP、VBPC、VBNC、VBN0 为理想偏置测试源；CMFB 误差级是实际 MOS。LEVEL=1 模型，不含工艺寄生与制造参数。'},
 'folded-offset-mc': {title:'全差分 Folded-Cascode · 失调蒙特卡洛',probe:'MPCL:d',summary:'在同一套 16 MOS 电路上，独立扰动输入对 M1/M2 的 VTO，逐样本扫描差分输入并提取输出差分零点。',steps:['默认 50 样本、seed=7；M1 和 M2 的阈值各叠加独立正态扰动，1σ=3 mV。','每个样本扫描 VOS=VIP−VIN，从 −20 mV 到 +20 mV，步长 50 µV；输入共模保持 1.2 V。','线性插值求 OUTP−OUTN=0 的唯一交点，定义为输入失调 VOS。若 M1 的阈值比 M2 高，所需 VIP−VIN 为正。','仅输入对阈值失配的简化近似为 σ(VOS)≈√2×3 mV；实测有限样本会有抽样偏差，直方图和 CDF 直接来自 ngspice。','目标为 |VOS|≤5 mV。选择样本并载入 DC 单点，再运行可查看完整差分转移曲线、MOS 工作点和引擎日志。'],note:'3 mV 为教学假设，未按面积、finger 或工艺 PDK 校准。无交点、多交点、无效参数或求解失败均不当作零失调或通过。'},
 mirror: { title: 'NMOS 电流镜', probe: 'MN2:d', summary: '用二极管连接的 MN1 产生栅压，MN2 复制电流；观察沟道长度调制和输出顺应范围。', steps: ['IREF 从 VDD 向参考支路注入 20 µA。MN1 的 D/G 同接 VBN，建立所需 VGS。', 'MN1/MN2 共栅、共源、体端接地；相同 W/L 给出近似相同电流。', '运行 DC 扫描 VDD。负载上电压 VDD−OUT 除以 RL，即得到输出电流；它只在 MN2 具有足够 VDS 时接近 20 µA。'], note: '源极和体端均为 0；不同 VDS 产生的镜像误差来自 LEVEL=1 模型的 LAMBDA。' },
 ota5: { title: '五管 OTA · 差分转单端', probe: 'MN2:d', summary: '两只 NMOS 差分输入管、两只 PMOS 电流镜负载，加一只 NMOS 尾电流管构成五管 OTA。', steps: ['VB 设置 MN5 的尾电流；INP/INM 的 1 V DC 偏置让输入对获得合适的源电位。', 'MP1 二极管连接产生 VBP，MP2 镜像左支路电流；左右支路的变化在 OUT 相加。', 'INP 的 AC=0.5∠0°，INM 的 AC=0.5∠180°，差分输入为 1 V，因此 OUT 的 dBV 可读为差分电压增益 dB。', '运行 AC，观察低频增益及 CL 造成的高频下降。改成 OP 检查 VBP、TAIL、OUT。'], note: '偏置 VB 由独立电压源提供；五管指 OTA 核心，不包含测试源与负载。有限输出电阻决定 DC 增益。' },
 'sc-integrator': { title: '开关电容积分器 · 两相时钟', probe: 'CF:p', summary: '两相非重叠时钟驱动采样/转移开关；五管 MOS OTA 与反馈电容把每次输入电荷累积为输出阶梯。', steps: ['φ1 导通 S1、关断 S2：CS 上板采样 VIN=1.02 V，下板固定 VCM=1 V，存入 CS·20 mV 电荷。', '死区内 S1/S2 均断开，避免输入源直接接到求和节点。', 'φ2 导通 S2：CS 上板接 SUM，OTA 将 SUM 拉近 VCM；采样电荷转入 CF，使输出下降。', '在波形与指标中查看第 2 个 φ2 相的 |SUM−VCM| 相末误差和窗口内 RMS。窗口从 PHI2 上升沿到下降沿前 50 ns。', '默认 CS=0.5 pF、CF=2 pF，理想每周期 ΔVOUT=−(CS/CF)(VIN−VCM)=−5 mV。到「快捷探针与原始结果」查看相邻周期的输出步进误差。缩短 φ2 高电平时间，观察误差怎样变化。'], note: 'OTA 为五管 LEVEL=1 MOS；S1/S2 为有 Ron/Roff 的受控电阻开关，不含 MOS 电荷注入。RDC=1 TΩ 提供 DC 反馈和缓慢泄漏，积分只在输出摆幅内成立。' },
};
export function measureScIntegrator(result: CircuitResult,bindings?:ScIntegratorRoles) {
 if (result.analysis.kind !== 'tran') return [];
 const devices = result.snapshot.devices, get = (id: string) => devices.find(d => d.id === id);
 const p = parseEngineering;
 let roles:ScIntegratorRoles,cs:number,cf:number;
 try{
  roles=validateScIntegratorRoles(bindings??defaultScIntegratorRoles);
  if(!bindings){
   const a=get('VPHI1'),b=get('VPHI2');
   if(!a||!b||a.kind!=='V'||b.kind!=='V'||a.values.wave!=='PULSE'||b.values.wave!=='PULSE')return [];
   roles={...roles,sampleThreshold:String((p(a.values.low)+p(a.values.high))/2),integrateThreshold:String((p(b.values.low)+p(b.values.high))/2)};
  }
  cs=roleCapacitance(result.snapshot,roles.samplingCap);cf=roleCapacitance(result.snapshot,roles.feedbackCap);
 }catch{return [];}
 if(![roles.output,roles.input,roles.common,roles.sampleClock,roles.integrateClock].every(n=>result.nodes.includes(n)))return [];
 const phase = (node: string, threshold:string) => {
  return {
   rises:timingEdges(result,{node,direction:'rising',threshold}),
   falls:timingEdges(result,{node,direction:'falling',threshold}),
  };
 };
 const phi1=phase(roles.sampleClock,roles.sampleThreshold),phi2=phase(roles.integrateClock,roles.integrateThreshold);
 const vector=(name:string)=>{const column=result.nodes.indexOf(name)+1;return result.rows.map(row=>({x:row[0],y:row[column]}));};
 const out=vector(roles.output),inSignal=vector(roles.input),cm=vector(roles.common);
 const samples: { cycle: number; time: number; output: number; delta: number | null; ideal: number; stepError: number | null }[] = [];
 for (let k=0;k<Math.min(1000,phi2.falls.length);k++) {
  const a=phi1.rises[k],b=phi1.falls[k],c=phi2.rises[k],d=phi2.falls[k];
  const sampleMargin=p(roles.margin)*(roles.marginMode==='fraction'?b-a:1),integrateMargin=p(roles.margin)*(roles.marginMode==='fraction'?d-c:1);
  if (!(a<b-sampleMargin && b<c && c<d-integrateMargin && (k===0||phi2.falls[k-1]<a) && (phi1.rises[k+1]===undefined||d<phi1.rises[k+1]))) break;
  const sampleTime=b-sampleMargin,time=d-integrateMargin;
  const vin=sampleAt(inSignal,sampleTime),vcm=sampleAt(cm,sampleTime),output=sampleAt(out,time);
  if(vin===null||vcm===null||output===null)break;
  const ideal=-cs/cf*(vin-vcm);
  const delta=k ? output-samples[k-1].output : null;
  samples.push({cycle:k+1,time,output,delta,ideal,stepError:delta===null?null:delta-ideal});
 }
 return samples;
}
export function advancedSchematicExample(name: ExtraExampleName, options: {packOta?:boolean} = {}): Schematic {
 if(name==='sram-array')return sramArrayWorkbenchExample();
 if(name==='folded-cascode'||name==='folded-offset-mc')return foldedWorkbenchExample(name==='folded-offset-mc');
 if(name==='sc-integrator-dual'){
  const first=advancedSchematicExample('sc-integrator');
  const {graph,ids}=copySelection(first,first.devices.map(d=>d.id),{x:0,y:940});
  const second=graph.devices.find(d=>d.kind==='X'&&ids.includes(d.id))!;
  second.instanceValues={'MN5.w':'160u'};
  return {...graph,title:extraExamples[name].title};
 }
 const graph: Schematic = { format: 'signal-lab-schematic', version: 3, title: extraExamples[name].title, devices: [], wires: [], labels: [], definitions:[], analysis: { ...defaultAnalysis } };
 const terminal = (raw: string): Terminal => { const [device, pin] = raw.split(':'); return { device, pin }; };
 const add = (kind: DeviceKind, id: string, x: number, y: number, values = {}, rotation = 0) => { const d = newDevice(kind, id, x, y); d.rotation = rotation; Object.assign(d.values, values); graph.devices.push(d); };
 const connect = (a: string, b: string, points?: Position[]) => { const id = 'w' + (graph.wires.length + 1); graph.wires.push({ id, a: terminal(a), b: terminal(b), ...(points ? { points } : {}) }); };
 const net = (name: string, ...anchors: string[]) => anchors.forEach(raw => {
  const anchor = terminal(raw), d = graph.devices.find(d => d.id === anchor.device)!, p = pins(d).find(p => p.pin === anchor.pin)!;
  const left = p.x < d.x - 15, low = p.x > d.x + 15 || p.y > d.y + 15;
  graph.labels!.push({ id: 'label' + (graph.labels!.length + 1), name, anchor, dx: left ? -name.length * 7 - 18 : 12, dy: low ? 24 : -14 });
 });
 if (name === 'mirror') {
  add('V', 'VDD', 160, 220, { dc: '1.8' }); add('I', 'IREF', 380, 180, { dc: '20u' });
  add('NMOS', 'MN1', 380, 360, { w: '10u', l: '2u' }); add('NMOS', 'MN2', 640, 360, { w: '10u', l: '2u' }); add('R', 'RL', 640, 180, { value: '20k' }); add('GND', 'G1', 160, 460);
  connect('IREF:n','MN1:d',[]); connect('RL:n','MN2:d',[]); connect('MN1:d','MN1:g',[{x:300,y:320},{x:300,y:360}]); connect('MN1:g','MN2:g',[{x:300,y:280},{x:560,y:280},{x:560,y:360}]);
  net('VDD','VDD:p','IREF:p','RL:p'); net('0','VDD:n','MN1:s','MN1:b','MN2:s','MN2:b','G1:p'); net('VBN','MN1:d'); net('OUT','MN2:d');
  graph.analysis={...defaultAnalysis,kind:'dc',source:'VDD',start:'0.2',stop:'1.8',step:'10m'}; return graph;
 }
 const sc = name === 'sc-integrator', shiftX = sc ? 320 : 0, shiftY = sc ? 120 : 0;
 add('NMOS','MN1',400+shiftX,320+shiftY,{w:'20u',l:'2u'}); add('NMOS','MN2',680+shiftX,320+shiftY,{w:'20u',l:'2u'});
 add('PMOS','MP1',400+shiftX,160+shiftY,{w:'40u',l:'2u'},180); add('PMOS','MP2',680+shiftX,160+shiftY,{w:'40u',l:'2u'},180);
 add('NMOS','MN5',540+shiftX,520+shiftY,{w:'80u',l:'2u'}); add('J','JT',540+shiftX,400+shiftY);
 add('C','CL',820+shiftX,320+shiftY,{value:'0.5p'});
 connect('MP1:d','MN1:d',[]); connect('MP2:d','MN2:d',[]);
 connect('MN1:s','JT:p',[{x:400+shiftX,y:400+shiftY}]); connect('MN2:s','JT:p',[{x:680+shiftX,y:400+shiftY}]); connect('JT:p','MN5:d',[]);
 connect('MP1:d','MP1:g',[{x:460+shiftX,y:200+shiftY},{x:460+shiftX,y:160+shiftY}]);
 connect('MP1:g','MP2:g',[{x:480+shiftX,y:160+shiftY},{x:480+shiftX,y:80+shiftY},{x:740+shiftX,y:80+shiftY},{x:740+shiftX,y:160+shiftY}]);
 connect('MP2:d','CL:p',[{x:800+shiftX,y:200+shiftY},{x:800+shiftX,y:280+shiftY}]);
 add('V','VDD',sc?1280:140,160,{dc:'1.8'}); add('V','VB',sc?1280:140,520,{dc:'0.55'}); add('GND','G1',sc?1280:140,640);
 net('VDD','VDD:p','MP1:s','MP1:b','MP2:s','MP2:b'); net('0','VDD:n','VB:n','MN1:b','MN2:b','MN5:s','MN5:b','CL:n','G1:p'); net('VBN','VB:p','MN5:g');
 net('VBP','MP1:d'); net('TAIL','JT:p'); net('OUT','MP2:d');
 if (!sc) {
  add('V','VIP',140,340,{dc:'1',ac:'0.5'}); add('V','VIM',940,340,{dc:'1',ac:'0.5',phase:'180'});
  net('INP','VIP:p','MN1:g'); net('INM','VIM:p','MN2:g'); net('0','VIP:n','VIM:n');
  graph.analysis={...defaultAnalysis,kind:'ac',start:'10',stop:'100meg'}; return graph;
 }
 add('V','VCM',1280,740,{dc:'1'}); add('V','VIN',140,220,{dc:'1.02'});
 add('V','VPHI1',140,460,{wave:'PULSE',high:'1.8',delay:'1u',rise:'10n',fall:'10n',width:'4u',period:'10u'});
 add('V','VPHI2',140,680,{wave:'PULSE',high:'1.8',delay:'6u',rise:'10n',fall:'10n',width:'4u',period:'10u'});
 add('S','S1',300,360,{},270); add('S','S2',580,360,{},90); add('J','JS',440,360);
 add('C','CS',440,500,{value:'0.5p'}); add('C','CF',900,140,{value:'2p'},90); add('R','RDC',900,20,{value:'1t'},90);
 connect('S1:n','JS:p',[]); connect('JS:p','S2:n',[]); connect('JS:p','CS:p',[]);
 net('VIN','VIN:p','S1:p'); net('PHI1','VPHI1:p','S1:cp'); net('PHI2','VPHI2:p','S2:cp');
 net('0','VIN:n','VPHI1:n','VPHI2:n','VCM:n','S1:cn','S2:cn'); net('VCM','VCM:p','CS:n','MN1:g');
 net('SUM','S2:p','CF:n','RDC:n','MN2:g'); net('OUT','CF:p','RDC:p'); net('SAMPLE','JS:p');
 graph.analysis={...defaultAnalysis,kind:'tran',duration:'85u',maxStep:'20n'};
 if(options.packOta===false)return graph;
 const chosen=['MN1','MN2','MP1','MP2','MN5','JT'],order=['INP','INM','OUT','VDD','VSS','VBN'];
 const ports=inspectEncapsulation(graph,chosen).map(p=>({...p,name:p.net==='VCM'?'INP':p.net==='SUM'?'INM':p.net==='0'?'VSS':p.name,side:p.net==='OUT'?'right' as const:p.net==='VDD'?'top' as const:['0','VBN'].includes(p.net)?'bottom' as const:'left' as const})).sort((a,b)=>(order.indexOf(a.name)<0?99:order.indexOf(a.name))-(order.indexOf(b.name)<0?99:order.indexOf(b.name)));
 const packed=encapsulateDevices(graph,chosen,{id:'builtin_ota5_v1',name:'OTA5',library:'入门模拟库',description:'五管 OTA：NMOS 差分对、PMOS 电流镜负载和 NMOS 尾管。VBN 为显式偏置端口，VSS 为体端/源极参考。',shape:'opamp',ports,instanceId:'XOTA1',x:860,y:420}).graph;
 // The top-level drawing emphasizes sampling, integration and six explicit OTA terminals.
 packed.wires=packed.wires.map(w=>w.a.device==='XOTA1'||w.b.device==='XOTA1'?{...w,points:undefined}:w);
 for(const l of packed.labels||[])if(l.anchor.device==='XOTA1'){const port=l.anchor.pin;l.dx=port==='INP'||port==='INM'?-50:12;l.dy=port==='VSS'||port==='VBN'?28:-16;}
 return packed;
}
