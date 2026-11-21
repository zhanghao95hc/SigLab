import { instrumentCourseMos } from './courseMos.ts';
import type { Params } from './models.ts';
import { defaultMosDesign } from './mosDesign.ts';
import type { MosDesign } from './mosDesign.ts';
import { defaultMosStimulus, validateMosStimulus } from './mosStimulus.ts';
import type { MosStimulus } from './mosStimulus.ts';
export type MosDevice = { id: string; type: 'NMOS' | 'PMOS'; d: string; g: string; s: string; b: string; w: number; l?:number; role: string; detail: string; x: number; y: number; gateRight?: boolean };
const core: MosDevice[] = [
  { id: 'M1', type: 'PMOS', d: 'nmir', g: 'vim', s: 'tail', b: 'vdd', w: 20, role: '反相输入', detail: '与 M2 组成 PMOS 差分对。经电流镜和第二级后，左输入是整机的 Vin−；单位反馈时接 Vout。', x: 170, y: 265 },
  { id: 'M2', type: 'PMOS', d: 'v1', g: 'vip', s: 'tail', b: 'vdd', w: 20, role: '同相输入', detail: '与 M1 共享尾电流；其漏端与 M4 漏端形成高阻节点 v₁。右输入是整机的 Vin+。', x: 370, y: 265, gateRight: true },
  { id: 'M3', type: 'NMOS', d: 'nmir', g: 'nmir', s: 'vss', b: 'vss', w: 10, role: '电流镜参考', detail: '漏栅短接，建立 NMOS 电流镜的栅压；同一栅网 nmir 驱动 M4。', x: 170, y: 485 },
  { id: 'M4', type: 'NMOS', d: 'v1', g: 'nmir', s: 'vss', b: 'vss', w: 10, role: '镜像有源负载', detail: '将 M1 支路电流镜像到 M2 支路，完成差分到单端转换。v₁ 的输出电阻来自 M2、M4 等器件的 ro。', x: 370, y: 485 },
  { id: 'M5', type: 'PMOS', d: 'tail', g: 'vbp', s: 'vdd', b: 'vdd', w: 20, role: '差分对尾电流', detail: '栅极由 VBP 偏置，向 PMOS 输入对提供总电流。此处电流源以真实 PMOS 表示。', x: 270, y: 150 },
  { id: 'M6', type: 'NMOS', d: 'vout', g: 'v1', s: 'vss', b: 'vss', w: 40, role: '共源第二级', detail: '栅极接 v₁，漏极输出 Vout；其跨导对应宏模型的 gm₂。它不是源极跟随器。', x: 860, y: 465 },
  { id: 'M7', type: 'PMOS', d: 'vout', g: 'vbp', s: 'vdd', b: 'vdd', w: 40, role: '第二级电流负载', detail: '从 VDD 向输出节点供给偏置电流。M6、M7 的并联输出电阻对应宏模型的 R₂。', x: 860, y: 150 },
];
const buffer: MosDevice[] = [
  { id: 'M8', type: 'NMOS', d: 'v1', g: 'vbc', s: 'vb', b: 'vss', w: 10, role: '共栅电流缓冲', detail: '漏端接高阻 v₁，源端 vb 接 Cc，栅端 VBC 在小信号下为交流地。低阻源端接收位移电流，经共栅管传到 v₁；对应有限 Rin 和 gmB。', x: 590, y: 285 },
  { id: 'M9', type: 'NMOS', d: 'vb', g: 'vbn', s: 'vss', b: 'vss', w: 10, role: '缓冲支路电流下拉', detail: '栅极由 VBN 偏置，维持 M8 的直流电流。节点 vb 接 M9 漏端，须留足其漏源饱和余量，并不等于直流 0 V。', x: 590, y: 485 },
  { id: 'M10', type: 'PMOS', d: 'v1', g: 'vbp', s: 'vdd', b: 'vdd', w: 10, role: '缓冲支路电流补偿', detail: '向 v₁ 供给直流电流，设计目标是与 M9 支路匹配，避免 M8 的静态电流全部由输入级提供。有限输出电阻会导致电流偏差，实际设计需校核匹配和饱和区。', x: 590, y: 150 },
];
export function opampMosDevices(mode: number, design: MosDesign = defaultMosDesign): (MosDevice & { l: number })[] {
  const widths = [design.win, design.win, design.wmirror, design.wmirror, design.wtail, design.w6, design.w7, design.w8, design.w9, design.w10];
  return (mode === 1 ? [...core, ...buffer] : core).map((m, i) => ({ ...m, w: widths[i], l: design.length }));
}
export const nodeLabel = (n: string) => ({ vdd: 'VDD', vss: 'VSS', v1: 'v₁', vb: 'vb', vip: 'Vin+', vim: 'Vin−', vout: 'Vout', nmir: 'nmir', tail: 'tail', vbp: 'VBP', vbn: 'VBN', vbc: 'VBC' }[n] || n);
function buildmakeOpampMosNetlist(p: Params, stepNs = .5, design: MosDesign = defaultMosDesign, input: MosStimulus = defaultMosStimulus): string {
  const ahuja = p.mode === 1;
  const s = validateMosStimulus(input), endV = Number((s.baselineV + s.stepMv / 1000).toFixed(12));
  return `Signal Lab - ${ahuja ? 'Ahuja common-gate' : 'ordinary Miller'} MOS topology reference
* Independent educational LEVEL 1 example, NOT calibrated to gm-R-C sliders.
* All W/L in um/um. Bulk: PMOS->VDD, NMOS->VSS.
* PMOS differential pair: M1 is overall inverting, M2 non-inverting.
* Bias voltages represent external bias-generator ports; startup not included.
* Illustrative gate capacitances: TOX=10 nm, overlap=0.2 fF/um; no foundry PDK.
VDD vdd 0 3.3
VSS vss 0 0
VBP vbp 0 ${design.vbp}
VBN vbn 0 ${design.vbn}
VBC vbc 0 ${design.vbc}
VIN vip 0 DC ${s.baselineV} AC 1 PULSE(${s.baselineV} ${endV} 1u ${s.riseNs}n ${s.riseNs}n 20u 40u)
VFB vim vout DC 0 AC 0
${opampMosDevices(p.mode, design).map(m => `${m.id} ${m.d} ${m.g} ${m.s} ${m.b} ${m.type === 'PMOS' ? 'PTEACH' : 'NTEACH'} W=${m.w}u L=${m.l}u`).join('\n')}
CC vout ${ahuja ? 'vb' : 'v1'} ${p.cc}p
CL vout vss ${p.cl}p
.model NTEACH NMOS (LEVEL=1 VTO=.45 KP=200u LAMBDA=.04 TOX=10n CGSO=200p CGDO=200p)
.model PTEACH PMOS (LEVEL=1 VTO=-.45 KP=100u LAMBDA=.04 TOX=10n CGSO=200p CGDO=200p)
.control
set noaskquit
set wr_singlescale
set wr_vecnames
set numdgt=15
op
print v(v1) v(vout) v(tail)${ahuja ? ' v(vb)' : ''}
let supply_current = -i(vdd)
print supply_current
${opampMosDevices(p.mode).map(m => `print @${m.id.toLowerCase()}[id] @${m.id.toLowerCase()}[vgs] @${m.id.toLowerCase()}[vds] @${m.id.toLowerCase()}[vdsat] @${m.id.toLowerCase()}[gm] @${m.id.toLowerCase()}[gds]\nprint @${m.id.toLowerCase()}[cgs] @${m.id.toLowerCase()}[cgd] @${m.id.toLowerCase()}[cgb] @${m.id.toLowerCase()}[cbd] @${m.id.toLowerCase()}[cbs] @${m.id.toLowerCase()}[gbd] @${m.id.toLowerCase()}[gbs] @${m.id.toLowerCase()}[gmbs]`).join('\n')}
* Keep the unity-follower DC bias; excite the feedback voltage source for AC.
* With vip AC-grounded, T = -Vout/Vim is the return gain at the MOS gate.
alter VIN acmag = 0
alter VFB acmag = 1
ac dec 80 1 1G
let loop_gain = -v(vout)/v(vim)
let loop_db = 20*log10(mag(loop_gain)+1e-30)
let loop_phase = 180/PI*cph(loop_gain+1e-30)
wrdata mos-loop.dat loop_db loop_phase
* Restore the input excitation for closed-loop AC and the configured transient.
alter VIN acmag = 1
alter VFB acmag = 0
ac dec 80 1 1G
let closed_db = 20*log10(mag(v(vout))+1e-30)
let closed_phase = 180/PI*cph(v(vout)+1e-30)
wrdata mos-ac.dat closed_db closed_phase
* Resolve the fast compensation-buffer ringing before plotting the step.
save all @cc[i] @cl[i]
tran ${stepNs}n 21u 0 ${stepNs}n
wrdata mos-tran.dat v(vip) v(vout) v(v1) v(tail)${ahuja ? ' v(vb)' : ''}
* Extra animation node kept separate to preserve the existing transient columns.
wrdata mos-nodes.dat v(nmir)
* Capacitor currents are positive from their first terminal (vout).
wrdata mos-current.dat @cc[i] @cl[i]
* Independently solve the DC target after preserving every transient vector.
alter VIN dc = ${endV}
op
let reference_scale = 0
setscale reference_scale
wrdata mos-target.dat v(vip) v(vout)
quit
.endc
.end
`;
}

export function makeOpampMosNetlist(...args:Parameters<typeof buildmakeOpampMosNetlist>){return instrumentCourseMos(buildmakeOpampMosNetlist(...args),'op');}
