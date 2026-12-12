import type { LessonContent } from './content';
import type { DeepLesson } from './deepContent';
import type { PrincipleGuide } from './principleGuides';
import { foldedSources } from './folded.ts';
import { biasGenerationGuide,biasGenerationTheory } from './biasGeneratorContent.ts';
import { biasSource } from './biasGenerator.ts';
export const foldedLesson:LessonContent = {
  title:'全差分折叠共源共栅运放',subtitle:'沿着电流与电压余量设计 folded-cascode 偏置，再闭合输出共模环路。',group:'模拟进阶',number:'05',model:'11 管 NMOS 输入 OTA · 连续时间 CMFB · MOS SPICE',
  goal:'能够分配折叠支路电流、计算偏置与饱和窗口，并解释共模检测、反馈极性及独立稳定性检查。',
  prediction:'保持 IB 不变而增大输入尾电流 Itail，每支折叠共栅管的静态电流会怎样变化？',answers:['减小，甚至可能使支路失去电流预算','随 Itail 一起增大','始终等于 IB'],correct:0,
  explanation:'折叠节点满足 IB=Itail/2+IF，所以 IF=IB−Itail/2。IB≤Itail/2 时，原来假设的正向折叠支路不成立。',
  tasks:['先固定 Itail=100 μA，把每支 IB 从 100 μA 降到 40 μA，沿 fx 节点检查 KCL。','恢复默认，降低输入共模或把输出共模参考推向电源端，检查先失去余量的管子。','固定 CL 与检测电容，提高 Acm，比较静态误差、0 dB 交越和相位裕度。','在“OTA 与 CMFB 管级仿真”核对 11 管核心的工作点和输出共模。若启用五管 MOS 误差级，单独检查这 5 只管和 VBN，再下载网表核对偏置连接。'],
  theory:[
    {title:'先沿 11 管核心找出信号路径',text:'M1、M2 和尾管 MT 构成输入级。每侧各有 4 只管，沿电源到地依次是顶部电流源 MPB、折叠共栅管 MPC、下拉共栅管 MNC 和底部电流源 MNS。输入差分对把电压差变为电流差，经 PMOS 共栅支路折到两个高阻输出。两端共用一级增益，另接偏置源和共模反馈环。'},
    {title:'先定义差模与共模，别混淆正负端',text:'本例左端是 outn，右端是 outp。vip 上升时，M1 吸走更多左折叠节点电流，outn 下降而 outp 上升。差模反馈控制两输出之差，不能单独确定它们的平均值。',formula:'V_{od}=V_{out+}-V_{out-},\\qquad V_{ocm}=\\frac{V_{out+}+V_{out-}}{2}'},
    {title:'在折叠节点先做电流预算',text:'默认尾电流 100 μA，平衡时每只输入管 50 μA。顶部每支供应 100 μA，剩余 50 μA 才流经折叠共栅管和底部下拉支路。总电源电流约 2IB；尾电流已经包含在这里，不能再重复相加。此估算不包含偏置发生器和 CMFB 放大器功耗。',formula:'I_F=I_B-\\frac{I_{tail}}{2}>0,\\qquad P_{core}\\approx 2I_BV_{DD}'},
    {title:'从过驱动反推尺寸和电流源偏压',text:'以 VTH=|VTP|=0.45 V、KPn=200 μA/V²、KPp=100 μA/V²、L=1 μm 作首轮平方律设计。固定电流降低 VOV 需要增加宽度；页面调整 VOV 会重新计算各管尺寸，并非对同一只管独立修改 VOV。λ 与体效应引起的修正要回到工作点检查。',formula:'\\frac{W}{L}=\\frac{2I_D}{K_PV_{OV}^{2}},\\quad V_{BT}=V_{THn}+V_{OV},\\quad V_{BP}=V_{DD}-(|V_{THp}|+V_{OV})'},
    {title:'共栅偏置必须由节点余量确定',text:'先选 fx=VDD−2VOV−0.2 V，使顶部电流源有余量；选 ns=VOV+0.1 V，使底部电流源有余量。再求 VBPC=fx−(|VTP|+VOV)，VBNC=ns+VTHn+VOV。默认 fx=2.7 V、ns=0.3 V、VBPC=2.05 V、VBNC=0.95 V。这些是首轮目标，并不等于 SPICE 的最终节点值。',formula:'V_{out,min}\\approx n_s+V_{OV},\\qquad V_{out,max}\\approx f_x-V_{OV}'},
    {title:'输入共模与输出共模分别检查',text:'尾节点约为 VICM−VTH−VOV；尾源仍需 VDS≥VOV。每端输出都必须落在饱和窗口内，允许差分峰值还要再乘二：若每端围绕共模只能摆 ±a，差分峰值为 2a、差分峰峰值为 4a。不要把差分摆幅和单端摆幅混报。',formula:String.raw`V_{ICM}\gtrsim V_{THn}+2V_{OV},\quad a=\min(V_{CMref}-V_{min},V_{max}-V_{CMref}),\quad |V_{od,pk}|\le 2a`},
    {title:'电阻平均检测与反馈执行方向',text:'两只相等 Rs 的中点在 DC 检测平均值；对共模看入是 Rs/2，因此检测极点由 (Rs/2)Csense 决定。对差模，两只电阻串接在输出之间，构成 2Rs 负载并降低差模增益。Vcm 偏高→检测高→误差放大器提高 VBN→两侧下拉增大→Vcm 降，这是本拓扑的负反馈方向。',formula:'V_{sense,DC}=\\frac{V_{out+}+V_{out-}}{2},\\quad \\tau_s=\\frac{R_s}{2}C_{sense}'},
    {title:'两个环路分别验收，再考虑真实实现',text:'先在连续时间三极点模型中检查输出、检测和误差放大器的极点。提高误差放大器增益可减小静态误差，也可能使交越频率接近非主极点并降低相位裕度。再进入“OTA 与 CMFB 管级仿真”，分别读取共模和差模回路的交越频率与相位裕度。五管 MOS 误差级的增益和极点由偏置与负载决定，不能直接套用行为模型的数值。'},
    ...biasGenerationTheory,
  ],
  assumptions:'NMOS 输入全差分、PMOS 折叠、NMOS 级联下拉；3.3 V 默认，LEVEL 1，无体效应。首轮尺寸忽略 λ，SPICE λ=0.02 V⁻¹；CL 为每端电容。VBP/VBPC/VBNC 可选实际产生电路，VBT 仍用理想电压源，CMFB 可选五管 MOS 误差级＋R/C 负载或行为 EA，VBN0 和 VCMref 仍为理想基准；原理示意曲线与 MOS 瞬态分别标明来源。',
  challenge:'用首轮偏置预算检查 IF ≥ 20 μA、输入管和尾管余量为正、每端输出最小余量 ≥ 0.5 V。用连续时间三极点模型检查共模环路 PM ≥ 55°、静态共模误差绝对值 ≤ 5 mV。管级结果单独记录。',hint:'先用 KCL 排除无电流预算，再选共模参考与输入共模。最后从 Acm 和误差放大器极点入手；调高增益前先看检测极点。',
  references:[{title:'Design of Analog CMOS Integrated Circuits',author:'Behzad Razavi',chapter:'单级放大器、折叠共源共栅、全差分与共模反馈；按目录定位',url:'https://www.mheducation.com/highered/product/Design-of-Analog-CMOS-Integrated-Circuits-Razavi.html'},{title:'ECE 614 · CMFB lecture notes',author:'Vishal Saxena · University of Delaware',chapter:'Lecture 1–4：电阻共模检测、CMFB 补偿与双环路仿真',url:foldedSources.cmfb},{title:'EECS 240 · Fully differential folded-cascode design exercise',author:'UC Berkeley · Niknejad',chapter:'偏置、差模与共模独立稳定性及 SPICE 验证方法；原题为 PMOS 输入，非本教程逐管参数',url:foldedSources.design}],
};
export const foldedIntroduction = {what:'全差分折叠共源共栅运放有两个输入和两个输出。它把输入电压差变成两路电流差，再通过共栅管送到高阻输出，常用于采样放大器和数据转换器前端。',why:'差分信号正确并不表示两个输出的平均电压正确。偏置决定每支器件有没有电流与电压余量，CMFB 则让两输出围绕合适的共模中心工作。',process:'先分配输入尾电流与顶部电流，再计算折叠支路电流；用目标过驱动估算尺寸和偏置，检查输入/输出摆幅。最后检测两个输出的平均值，调节共同下拉偏压，把共模拉回参考。',example:'Itail=100 μA、每支 IB=100 μA 时，每侧输入管与折叠支路各流 50 μA。若把 IB 降至 40 μA，原来的正向折叠电流预算便不成立，即使示意图仍画着完整晶体管。',experiment:'保持差分路径不变，增加共模检测电容。你预测共模静态误差与相位裕度分别怎样变化？'};
export const foldedDeep:DeepLesson = {
  axes:[['branch','每支上拉电流','μA'],['ov','目标过驱动','V'],['cmgain','CMFB 误差增益','V/V'],['csense','检测电容','pF']],scope:'首轮偏置/饱和预算与独立三极点连续 CMFB；扫描不等于重新进行 MOS 工作点或 PVT 验证。',experiment:'固定输入尾电流，扫描 IB 找到正电流预算；随后固定电流，分别扫描检测电容与 CMFB 增益，比较静态误差和裕度。',
  topics:[{title:'由 KCL 到尺寸',steps:['在平衡点令每只输入管流 Itail/2。','顶部电流 IB 的剩余部分流入折叠支路，先确认 IF>0。','按每只管实际电流和目标过驱动分别求 W/L，再用复制支路检查偏置跟踪。'],equation: [
      String.raw`I_F=I_B-\frac{I_{\mathrm{tail}}}{2}`,
      String.raw`\frac{W}{L}=\frac{2I_D}{K_P V_{\mathrm{OV}}^2}`,
    ],example:'100 μA 尾源、100 μA 顶支路、VOV=0.2 V：输入 NMOS W/L=12.5，尾 NMOS=25，顶 PMOS=50，折叠 PMOS=25，底部 NMOS=12.5。',boundary:'这些是忽略 λ 的首轮尺寸。初始电压源基线不是自偏置发生器；新产生电路仍外加 Iref，也不能由再建立波形证明上电启动。'},
    {title:'由节点预算到五个偏压',steps:['选 fx 为顶部电流源保留余量，选 ns 为底部电流源保留余量。','从 PMOS 共栅的 VSG 与 NMOS 共栅的 VGS 反推 VBPC、VBNC。','检查 VBT/VBP/VBN 的基值，并在 SPICE 对全部 MOS 回查 |VDS|−|VDSAT|。'],equation: [
      String.raw`V_{\mathrm{BT}}=V_{\mathrm{BN}}=V_T+V_{\mathrm{OV}}`,
      String.raw`V_{\mathrm{BP}}=V_{\mathrm{DD}}-(|V_{Tp}|+V_{\mathrm{OV}})`,
      String.raw`V_{\mathrm{BPC}}=V_{\mathrm{fx}}-(|V_{Tp}|+V_{\mathrm{OV}})`,
      String.raw`V_{\mathrm{BNC}}=V_{\mathrm{ns}}+V_T+V_{\mathrm{OV}}`,
    ],example:'默认 VBT=VBN=0.65 V、VBP=2.65 V、VBPC=2.05 V、VBNC=0.95 V，输出窗口约 0.5～2.5 V。',boundary:'真实器件的 VTH 受体效应、工艺、温度影响，三路 MOS＋电阻产生可以替换相应理想源，但仍须核对同位条件、启动与角落。'},
    {title:'CMFB 的极性、DC 与交越',steps:['写出平均检测与执行器符号，确认 Vcm 上升会使下拉电流增加。','环路 DC 增益为 Acm·gm,sink·Rcm，稳态扰动被 1+T0 衰减。','将输出、检测、EA 三极点一起代入，在 0 dB 交越读取相位裕度；差模环路另测。'],equation: [
      String.raw`T_0=A_{\mathrm{cm}}\,g_{m,\mathrm{sink}}R_{\mathrm{cm}}`,
      String.raw`T_{\mathrm{cm}}(s)=\frac{T_0}{(1+s\tau_{\mathrm{out}})(1+s\tau_{\mathrm{sense}})(1+s\tau_{\mathrm{EA}})}`,
      String.raw`\Delta V_{\mathrm{cm,DC}}=\frac{\Delta I\,R_{\mathrm{cm}}}{1+T_0}`,
    ],example:'Rs=1 MΩ、Csense=50 fF，τsense=25 ns，检测极点约 6.37 MHz。检测电容增加不改变 DC 平均公式，却会增加相位滞后。',boundary:'三极点曲线未按 MOS 网表标定；管级瞬态稳定也不能代替断环 AC、步长收敛、PVT、噪声和启动检查。'}],
  questions:[['为什么总电源电流不是 2IB+Itail？','输入尾电流已由两只顶部源的电流分流供应；重复相加会把同一股电流算两遍。外部偏置和 CMFB 电路功耗仍要另计。'],['Rs 很大是否只有好处？','可减轻差模负载，但与检测电容形成更低的检测极点，也带来热噪声和潜在泄漏/失配问题。'],['差分输出为零时，为什么还可能不正常？','两输出可能一起贴近某条电源轨。零差模并未约束平均电压，必须检查共模与每只器件的余量。']],
};
const step=(title:string,where:string,action:string,why:string,read:string,focus:string,marks:Record<string,number>={} )=>({title,where,action,why,read,focus,marks});
export const foldedGuides:PrincipleGuide[]=[biasGenerationGuide,{
  id:'bias-design',title:'从 11 管拓扑逐步确定偏置',lead:'沿 VDD→MPB→fx 先数清电流，再沿 MPC→输出→MNC→MNS 检查电压。左输出 outn、右输出 outp，所有相同偏压名表示同一网络。',diagram:'图与下载网表共用逐管端子和尺寸。上方两支顶部源分别分流给输入对与折叠支路；底部 MNSL/MNSR 共用 CMFB 控制 VBN。',nodes:[['fxL / fxR','输入漏端与 PMOS 共栅源端的折叠节点。'],['MPC / MNC','上下共栅管提高输出阻抗，也各需要电压余量。'],['VBT / VBP / VBPC / VBNC','确定尾源、顶源、折叠点与底部中间点。'],['VBN','下拉电流基准加 CMFB 修正；并非输入尾源偏压。']],
  steps:[step('先数平衡电流','M1、M2、MT','100 μA 尾电流平均分成两路，各为 50 μA。','两个输入相等、器件对称且余量充足，才可用这个平衡假设。','看图中 MT 和输入对，先别把两侧折叠电流等同于尾电流。','MT'),step('沿折叠节点做 KCL','MPBL → fxL → M1 / MPCL','顶部 100 μA 减去 M1 的 50 μA，留下 50 μA 流经 MPCL。','同一节点的流入等于流出；若顶部供电不足，原来的偏置假设会失效。','电流图在 IB=50 μA 处为边界，右侧才有正折叠预算。','MPCL',{current:100}),step('从电流和过驱动求尺寸','MPBL、M1、MNSL','按各管的实际电流、KP 和目标 VOV 计算各自 W/L。','NMOS 与 PMOS 的 KP 不同，同样电流和过驱动也需要不同尺寸。','点击 MOS 查看端子与尺寸；默认输入 NMOS=12.5，折叠 PMOS=25。','M1'),step('先定中间节点，再定共栅偏压','fxL、nsL、VBPC、VBNC','目标 fx=2.7 V，ns=0.3 V，得到 VBPC=2.05 V、VBNC=0.95 V。','共栅偏压用于固定其源端，目的是保留相邻电流源的饱和余量。','偏压表给出目标；实际 MOS 节点要运行工作点核对。','MNCL'),step('核对输出和输入窗口','outp / outn 与 tail','默认每端输出窗口约 0.5～2.5 V，参考共模为 1.65 V。','每一输出都需满足上下器件饱和；输入尾源还需要独立的输入共模余量。','看余量图：正值是首轮可行，负值表示参考越界。','MNSL',{headroom:1.65})],
  pitfall:'固定电流改变 VOV 时，示例会重算器件宽度。不能把它解释成对同一只真实 MOS 的独立旋钮；理想外加偏压也不是完整自偏置/启动网络。',check:['保持 IB=100 μA，把 Itail 增到 200 μA，会发生什么？','IF 变为零，折叠支路失去正电流预算；必须先重新分配电流，不能继续套用该工作点的增益或摆幅。'],
},{id:'cmfb-design',title:'共模反馈：先确认负反馈，再看速度与裕度',lead:'差模控制两个输出的差，共模控制平均值。本例用两只匹配电阻检测平均值，带限误差放大器提高或降低共同下拉偏压。',diagram:'11 管 OTA 为 MOS 级，电阻平均检测为无源网络，EA 方块是带一个极点的行为误差放大器。VBN 控制 MNSL/MNSR，而 VBT 仍固定输入尾电流。',nodes:[['Rs + Rs / Vsense','匹配时在 DC 提取平均值；检测电容使动态值滞后。'],['VCMref / EA','比较目标共模与检测值；本例 EA 正增益。'],['MNSL / MNSR','VBN 上升使两侧下拉电流同向增加。'],['CM 与 DM','Rs 对差模形成 2Rs 负载；共模环路与差模环路分别检查。']],
  steps:[step('先看两个输出的平均值','outp、outn、Vsense','差模示意信号让两个输出一升一降，平均值保持参考附近。','匹配电阻使差模在平均时抵消；差模零并不保证共模正确。','两端图叠加规定的差分信号，平均值图单独观察共模。','MNSR',{outputs:.5}),step('向两侧同时注入扰动','两个输出负载','t=1 μs 后每端注入同向电流，平均输出向上偏移。','同向扰动是共模激励，不能靠只检测两输出之差的差模反馈消除。','看共模图 1 μs 附近变化；检测节点因 RC 稍晚跟随。','MNCL',{cm:1}),step('控制 VBN 增加下拉','Vsense → EA → MNSL / MNSR','平均值偏高导致 VBN 增加，两侧共同下拉增强。','执行器的负增益与误差放大器正增益构成负反馈；换到顶部偏压时必须重新判定符号。','偏置波形与共模波形读同一时刻，不能把 VBN 当作输出共模。','MNSL',{cm:1.2,bias:1.2}),step('静态误差与检测速度分别看','三极点共模环路','有限增益留下 DC 误差；检测极点和 EA 极点则影响建立与振铃。','提高 Acm 可减小 DC 残差，但交越升高后可能遇到额外相位滞后。','幅度图找 0 dB，随后在同一频率读取相位，得到共模 PM。','MNSR',{cm:4}),step('把手算带到 MOS 仿真','全部 11 只 MOS 的工作点','运行 MOS OTA＋行为 EA，检查两端输出、实际共模、VBN 与每只管的饱和余量。','首轮尺寸忽略 λ，解析 Rout 也只是近似，不能要求不同层级的每个数完全重合。','交互实验已有 MOS CMFB 与双环注入，并新增独立基线的噪声和主要性能测试；完整 PVT、版图寄生、偏置参考供电路径与启动仍须另验。','MPCR',{cm:8})],
  pitfall:'差模环路稳定不代表共模环路稳定。瞬态看起来平滑也不等于已验证 MOS 级共模相位裕度；三极点 PM 与管级结果有不同模型边界。',check:['把两只检测电阻同时增大，DC 平均公式和检测极点各怎样变化？','理想 DC 平均仍是 (Vout++Vout−)/2；(Rs/2)Csense 增大使检测极点下降，且差模 2Rs 负载减轻。需同时检查增益、检测延迟和噪声。'],
}];
