import type { PrincipleGuide } from './principleGuides';
import type { BiasConfig } from './biasGenerator';
import { biasDefaults } from './biasGenerator.ts';
export function biasGuideConfig(phase=0):BiasConfig {
  if(phase<3)return {...biasDefaults,kind:(['vbp','vbpc','vbnc'] as const)[phase],lambda:0,gamma:0};
  return {...biasDefaults,mode:phase===3?'diode':'replica',wrongBody:phase===5,sourceOffset:phase===6?.05:0,scale:phase===7?.25:.5};
}
export const biasGenerationGuide:PrincipleGuide={
  id:'bias-generation',title:'VBP、VBPC、VBNC 产生电路与同位管',
  lead:'同位管在这里指主支路对应电气位置的复制管（replica）。它不是“放在旁边的一只 MOS”：先对应器件类型、L 和电流密度，再对应源、体、漏端工作条件，才能把复制支路求出的栅压送回主支路。',
  diagram:'左侧 MOS 强制流过已知参考电流，求出 gate；右侧是对应主管的独立测试管，两侧栅相连。左侧电流源与右侧蓝色电压钳位是明确标注的测试辅助元件；受控漏压 EA 只作理想静态伺服。',
  nodes:[['MGEN ↔ MMAIN','同类型、同 L；Wref=k·Wmain，Iref=k·Imain,target，使电流密度相等。'],['S 与 B','先对应源端高度与体端连接，否则同一 gate 也不代表相同 VGS 与 VTH。'],['D','有限 λ 时，不同 VDS/VSD 引入确定性复制误差；对齐 D 只对所选 DC 点成立。'],['gate / 偏压输出','由参考电流、器件与电平移位网络求得，不能把“电压相同”当成“电流必相同”。']],
  steps:[
    {title:'VBP：先用电流求 VSG',where:'MGEN 的 S、D/G 与外部 Iref',action:'S 接 VDD，D/G 短接，Iref 从漏端抽走电流。忽略 λ 与体效应时，VSG≈0.65 V，所以 VBP≈2.65 V。',why:'不是先指定 gate 为 2.65 V，而是器件栅压调整到恰好能供应 Iref。Iref/Wref 与主管目标电流密度对应。',read:'第一步的图刻意使用 λ=γ=0，先看清 PMOS 的减号；主支路对应 MPBL/MPBR。',phase:0,focus:'MGEN',marks:{}},
    {title:'VBPC：复制管的源也要放到 fx',where:'VDD → RP → MGEN 源端 → 漏端 Iref',action:'先由 Iref·RP=0.6 V 把复制源端放在 2.7 V，再减去约 0.65 V 的 VSG，产生 VBPC≈2.05 V。',why:'主折叠 PMOS 的 S 不在 VDD；直接复用 VBP 会改变 VSG。电阻提供明确的电平位移，而不是把两个 PMOS 栅直接相连。',read:'跟着同一股 Iref 看 RP 压降；复制管对应 MPCL/MPCR，不是顶部 MPB。本步仍为 λ=γ=0。',phase:1,focus:'MGEN',marks:{}},
    {title:'VBNC：先抬源，再加 VGS',where:'Iref → MGEN → RN → VSS',action:'RN 上形成 0.3 V，把复制源端放在 ns；VGS≈0.65 V，所以 gate≈0.95 V。',why:'NMOS 源端高度会直接加到 gate 电压上。若只用接地二极管管得到 0.65 V，不能让主共栅管的源端正确停在 ns。',read:'同位关系是 MGEN ↔ MNCL/MNCR。0.95 V 是忽略体效应和 λ 的首轮值，后续步骤重新打开它们。',phase:2,focus:'MGEN',marks:{}},
    {title:'同样的栅压，电流仍可能不一样',where:'两侧 VGS、VDS、VSB',action:'现在打开 λ=0.04 V⁻¹、γ=0.4 V½。二极管复制管有 D=G，但主管 D 在 1.65 V；两者 VDS 不同。',why:'即使电流密度设计相同、VGS/VSB 相同，电流仍含 (1+λVDS) 项。二极管连接只是求栅压的方法，并未自动复制主管的全部端电压。',read:'对照表中的 D/G/S/B；看下方漏端误差曲线在偏移为 0 时是否仍非零。',phase:3,focus:'MMAIN',marks:{'copy-error':0}},
    {title:'受控漏压：让 D 也处在对应位置',where:'复制管 D 与静态伺服 EA',action:'理想伺服把复制 D 约束到主管设计 DC 漏压 1.65 V；Iref 仍决定 gate。',why:'这让同类型、L、电流密度、源、体、漏条件同时接近，减小有限 λ 的系统性误差。主管输出离开该 DC 点后仍可能出现误差。',read:'这是一种说明同位条件的理想静态伺服，不是已设计好的全 MOS 偏置放大器或稳定性证明。',phase:4,focus:'MGEN',marks:{'copy-error':0}},
    {title:'反例：复制管体端接错',where:'复制管 B 与主管 B',action:'故意把复制管体端接自己的源，但主管体仍在地。两管 VSB 不同，阈值不再对应。',why:'相同 VGS 不能抵消不同 VTH；只对齐漏压修复不了体效应错配。独立体接还受工艺阱结构约束。',read:'在 γ 曲线上看错误随 γ 增大；γ=0 会掩盖这个错误，因此不能用无体效应模型证明体接法正确。',phase:5,focus:'MGEN',marks:{'body-error':.4}},
    {title:'反例：同位源端高度被破坏',where:'主管 S 比复制源端高 50 mV',action:'保留共用 gate 与受控参考漏压，只把主管源端提高 50 mV。',why:'主管 VGS 下降，VSB 又上升，使 VTH 增加。复制关系被两个因素同时破坏，并不是漏压伺服能自动修复的误差。',read:'源端偏移曲线给出电流误差；不要把同位理解成只对齐器件名称或版图位置。',phase:6,focus:'MMAIN',marks:{'source-error':.05}},
    {title:'正确缩放与实际偏置网络的边界',where:'Iref、Wref 与 RN/RP',action:'把复制比例从 1/2 改为 1/4，电流和宽度同时缩小；为保持 IR 位移，电阻需相应增大。',why:'复制的是工作条件与电流密度，不是电流绝对值。电阻和 Iref 的变化、随机失配、寄生和温度仍会限制实际匹配。',read:'比例扫描中偏压近似不变。主 OTA SPICE 可切换三路 MOS＋电阻产生；参考电流、自启动与完整偏置环补偿仍需独立设计。',phase:7,focus:'MGEN',marks:{'scale-voltage':.25}},
  ],
  pitfall:'“同位”强调电气对应条件。相同 W/L、不加区分地共栅、或仅把器件画得对称，都不能保证相同电流。良好版图降低部分失配，也不能替代 VDS、VSB 与饱和检查。',
  check:['为什么缩小复制支路电流后，只缩小 W 而保持原 RN/RP 不变，会改变共栅偏压？','Iref 与 W 同比例缩小可保持目标电流密度，但 Iref·R 同时减小，源端的电平位移不再对应主支路。要保持源端高度，应重新设计 R，并核对它的工艺和温度变化。'],
};
export const biasGenerationTheory=[
  {title:'同位管究竟复制什么',text:'本教程把“同位管”用于表示主电路对应位置的复制器件。需要匹配器件类型与沟道长度，以及 I/(W/L)；再核对 S 的电位、B 的连接、D 的 DC 电位和工作区。相同的 gate 只是共享一个偏压，不自动意味着相同 VGS、VTH 或 ID。复制比例 k 改变时，Iref 与 Wref 必须一起缩放。',formula:'I_{ref}=kI_{main,target},\\quad (W/L)_{ref}=k(W/L)_{main}'},
  {title:'VBP：电流建立 VSG，再从电源减去它',text:'让参考电流从二极管连接 PMOS 漏端抽走，S/B 接 VDD。若 gate 太高，PMOS 电流不足，gate 会下降直到电流平衡。产生的 VBP 接主顶部源栅。参考管 D=G，而主管 D≈fx，有限 λ 时两支路的漏压差仍会形成复制误差。',formula:'V_{BP}=V_{DD}-V_{SG,ref}'},
  {title:'VBPC：源位移必须与折叠节点对应',text:'在 VDD 与复制 PMOS 源之间串 RP，强制参考电流令其产生 Iref·RP 压降。默认无体效应首轮设计为 0.6 V 位移，复制源端为 fx=2.7 V，再扣除 VSG 得到 2.05 V。体效应使所需 VSG 增大，VBPC 会相应降低；不能无条件套用 2.05 V。',formula:'V_{BPC}=V_{DD}-I_{ref}R_P-V_{SG,ref}'},
  {title:'VBNC：不是两个 VGS 简单相加',text:'参考 NMOS 源端经 RN 接地，源电位由 Iref·RN 设置为 ns。其 D/G 短接，得到 VBNC=Iref·RN+VGS。默认 λ=γ=0 时为 0.3+0.65=0.95 V。体仍接地时，源抬高会增加 VTH，必须把相同体效应复制到参考支路。堆叠两个二极管 VGS 通常给出不同高度和摆幅代价。',formula:'V_{BNC}=I_{ref}R_N+V_{GS,ref}'},
  {title:'同位条件中的 VDS 与 VSB 为什么关键',text:'在两管类型、L、单位电流密度和体偏对应（NMOS 用 VSB、PMOS 用 VBS），且均饱和的前提下，VDS 差通过沟道长度调制进入电流比。若 VSB 不对应，阈值差会再改变有效过驱动，不能只用 λ 的电流比修正。用受控参考漏压可以说明如何减小这类系统误差，但不代表随机失配消失。下面的阈值式以 NMOS 为例。',formula:'\\frac{I_{main}}{I_{ref}/k}\\approx\\frac{1+\\lambda |V_{DS,main}|}{1+\\lambda |V_{DS,ref}|},\\qquad V_{TH}=V_{TH0}+\\gamma(\\sqrt{\\Phi+V_{SB}}-\\sqrt{\\Phi})'},
  {title:'受控漏压复制的反馈方向',text:'以参考 D 偏高为例：NMOS 支路提高 gate，MOS 下拉电流增加，D 被拉低；PMOS 支路提高 gate，VSG 降低、上拉电流减小，漏端电流源继续把 D 拉低。因此本实验两种极性都用“D 偏高→gate 提高”的负反馈约束。真实伺服还要满足输入共模、输出摆幅、带宽及补偿条件。这里使用理想静态伺服，只核对 DC 同位条件，没有验证实际偏置环的稳定性。'},
  {title:'从产生偏压到完整偏置系统',text:'由 MOS 和电阻构成的偏置网络可接入主 OTA 的 SPICE 电路，替换 VBP、VBPC、VBNC 三路理想电压源。参考电流仍外加，电阻位移不具备自动追踪所有 PVT 的能力，伺服对照使用理想静态 EA；完整电流基准、自启动、偏置环稳定性、噪声和版图统计匹配仍分别验收。不要把参考电流阶跃后的再建立波形当作自启动证明。'},
];
