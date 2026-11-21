import { defaults, mosModel, opampModel, sarConvert, dacWeights } from './models.ts';
import type { LessonId, Params, Point } from './models.ts';
import { extraModel, firstOrderDelta, sampleParameters } from './extraModels.ts';
import type { ExtraModel, ExtraSeries, ExtraView } from './extraModels.ts';
import { isExtraLesson } from './courseSchema.ts';
import { cmfbBehavior, cmfbBias, cmfbDefaults, cmfbLectureUrl, cmfbSensorSamples } from './cmfb.ts';
import { simulateSramBehavior } from './sram.ts';
import { digitalModel } from './digital.ts';
import { foldedBias, foldedSources } from './folded.ts';
import { biasAnalysis,biasDefaults,biasSource } from './biasGenerator.ts';

export type PrincipleFigure = ExtraView & { kind: string };
export type PrincipleExample = {
  params: Params; conditions: string; scope: string; figures: PrincipleFigure[];
  facts: [string, string][]; model?: ExtraModel;
  topology?: 'sample-hold' | 'charge-transfer';
  table?: { columns: string[]; rows: string[][] };
  stepMarks?: Record<number, Record<string, number>>;
};
const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)', blue = 'var(--trace-blue)', grey = 'var(--trace-reference)';
const line = (label: string, points: Point[], color = green, dashed = false): ExtraSeries => ({ label, points, color, dashed });
const seq = (lo: number, hi: number, n: number, fn: (x: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const x = lo + (hi - lo) * i / (n - 1); return { x, y: fn(x) }; });
const flat = (lo: number, hi: number, y: number) => [{ x: lo, y }, { x: hi, y }];
// Encode jumps with repeated x values; digital values must not become artificial ramps.
export function principleStairs(points: Point[]): Point[] {
  return points.flatMap((p, i) => i ? [{ x: p.x, y: points[i - 1].y }, p] : [p]);
}
// Right-continuous interpolation: a marker exactly on a switching edge reads the new state.
export function principleValueAt(points: Point[], x: number): number | null {
  if (!points.length || x < points[0].x || x > points[points.length - 1].x) return null;
  let lo = 0, hi = points.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (points[mid].x <= x) lo = mid + 1; else hi = mid; }
  const a = points[lo - 1], b = points[lo];
  return !b || a.x === x ? a.y : a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
}
const fig = (id: string, label: string, x: string, y: string, series: ExtraSeries[], note: string, kind = '时间波形'): PrincipleFigure => ({ id, label, x, y, series, note, kind });
const view = (m: ExtraModel, id: string, kind: string): PrincipleFigure => ({ ...m.views.find(v => v.id === id)!, kind });
const f = (v: number, digits = 3) => v.toFixed(digits);

export function buildPrincipleExample(lesson: LessonId, guide: string): PrincipleExample {
  let p = { ...defaults[lesson] };
  if (lesson === 'noise') p = { ...p, amplitude: 100 };
  if (lesson === 'sampling' && guide === 'charge') p = { ...p, cap: 10 };
  if (lesson === 'comparator' && guide === 'regenerate') p = { ...p, vdiff: .2, offset: -.5, deadline: 15 };
  if (lesson === 'dac') p = { ...p, mismatch: 0, trim: 0 };
  if (lesson === 'opamp') p = { ...p, mode: guide === 'ahuja' ? 1 : 0 };
  if (lesson === 'sram') p = { ...p, initial: guide === 'read' ? 0 : 1, data: 0, mode: guide === 'read' ? 1 : 2 };
  if (lesson === 'digital') p = { ...p, gate: 0, a: 0, clock: 2, skew: 0, logic: 1, minlogic: .2 };
  const m = isExtraLesson(lesson) ? extraModel(lesson, p) : undefined;
  const result: PrincipleExample = { params: p, conditions: '', scope: '', figures: [], facts: [], model: m };
  if (lesson === 'folded') {
    const b=foldedBias(p);
    result.conditions='VDD=3.3 V，Itail=100 μA，IB=100 μA/支，VOV=0.2 V，VICM=1.2 V，VCMref=1.65 V。';
    result.scope='首轮偏置/尺寸估算与独立三极点 CMFB；理想偏压及行为 EA，不冒充完整偏置发生器或 MOS CMFB。两端差分示意信号与真实 MOS SPICE 分开。';
    result.figures=guide==='bias-design' ? [fig('current','IB 改变时剩余多少折叠电流','顶部每支电流 / μA','折叠电流 / μA',[line('IF=IB−Itail/2',seq(40,200,161,x=>x-p.tail/2)),line('零电流边界',flat(40,200,0),grey,true)],'负值表示原偏置假设不可行，不是真实电流反向计算。','静态预算'),fig('headroom','共模参考移动时，上下余量谁先用尽','输出共模参考 / V','余量 / V',[line('下侧余量',seq(.4,2.6,111,x=>x-b.lower)),line('上侧余量',seq(.4,2.6,111,x=>b.upper-x),orange)],'两条余量都为正，才可在该共模附近保留饱和摆幅。','静态预算')] : ['cm','outputs','bias','loop','phase'].map(id=>view(m!,id,id==='loop'||id==='phase'?'共模频率响应':'时间波形'));
    result.facts=[['IF',`${b.fold} μA`],['VBT / VBP',`${b.vbt.toFixed(2)} / ${b.vbp.toFixed(2)} V`],['VBPC / VBNC',`${b.vbpc.toFixed(2)} / ${b.vbnc.toFixed(2)} V`],['每端输出窗口',`${b.lower.toFixed(2)} ～ ${b.upper.toFixed(2)} V`]];
    if(guide==='bias-generation') {
      const c={...biasDefaults,kind:'vbnc' as const};
      result.conditions='前三步先取 λ=γ=0 推导三路偏压；后续对照取 λ=0.04 V⁻¹、γ=0.4 V½、k=1/2，固定主支路参考点。每步图中标明当前产生电路。';
      result.scope='曲线是独立平方律＋沟道长度调制＋体效应的静态解析对照，横轴不是时间；伺服表示理想 DC 漏压约束。主 OTA 的生成偏置模式仍用 γ=0；不要跨模型直接比较电压数值。';
      result.figures=[
        {...fig('copy-error','漏压对应：对齐 DC 点后，主管输出变化仍有误差','主管漏端相对设计点偏移 / V','电流复制误差 / %',[line('二极管复制',seq(-.4,.4,81,x=>biasAnalysis({...c,drainOffset:x}).errorPct)),line('受控漏压同位复制',seq(-.4,.4,81,x=>biasAnalysis({...c,mode:'replica',drainOffset:x}).errorPct),orange)],'两种方式都匹配单位电流密度和源/体条件；只有后一种对齐参考漏压。','静态扫描'),digitsY:3},
        {...fig('body-error','体端对应：漏压相同也补不了 VTH 差','体效应系数 γ / V½','电流复制误差 / %',[line('体端正确',seq(0,.6,61,gamma=>biasAnalysis({...c,mode:'replica',gamma}).errorPct)),line('复制管 B 错接 S',seq(0,.6,61,gamma=>biasAnalysis({...c,mode:'replica',gamma,wrongBody:true}).errorPct),orange)],'NMOS 主管体接地；源端均为 0.3 V。γ=0 会掩盖错误接体的影响。','静态扫描'),digitsY:2},
        {...fig('source-error','源端对应：VGS 与体效应会同时改变','主管源端相对复制源端偏移 / V','电流复制误差 / %',[line('受控漏压，移动主管 S',seq(-.1,.1,81,sourceOffset=>biasAnalysis({...c,mode:'replica',sourceOffset}).errorPct),orange)],'gate 不变而源抬高时，VGS 下降、VSB 上升；只固定参考漏压不会修复它们。','静态扫描'),digitsY:2},
        {...fig('scale-voltage','正确缩放：同时缩放 I 与 W，重设 R','复制比例 k','VBNC / V',[line('保持同位条件',seq(.25,2,71,scale=>biasAnalysis({...c,mode:'replica',scale}).gate))],'每点同时重设 Iref、Wref 与 RN，保持源位移及电流密度；不是只改参考电流。','静态扫描'),digitsY:4},
      ];
      result.facts=[['忽略 λ、γ 时 VBP / VBPC / VBNC','2.650 / 2.050 / 0.950 V'],['同位误差实验的源与体','S=0.300 V，B=0 V'],['λ=.04、γ=.4 的受控漏压 VBNC',`${biasAnalysis({...c,mode:'replica'}).gate.toFixed(5)} V`]];
    }
  } else if (lesson === 'intro') {
    const tau = p.r * p.c * .001, end = 10 * tau, half = 1 / 8192;
    result.conditions = `R=${p.r} kΩ，C=${p.c} pF，Vin=0→1 V，Vout(0)=0 V。`;
    result.scope = '理想一阶 RC 的解析解；图上的 12 位条件只用于精度预算，并未加入 ADC、热噪声或开关。';
    result.figures = [fig('step', '同一次阶跃：输入与输出', '时间 / μs', '电压 / V', [line('Vin', flat(0, end, 1), grey, true), line('Vout', seq(0, end, 501, t => 1 - Math.exp(-t / tau)))], 't=0 表示输入刚跳变之后；电容电压仍连续。'), fig('error', '把指数尾部换成精度指标', '时间 / μs', '相对残差 / dB', [line('20log₁₀|1−Vout|', seq(0, end, 501, t => -20 * t / tau / Math.LN10), orange), line('12 位半 LSB', flat(0, end, 20 * Math.log10(half)), grey, true)], '−78.27 dB 对应 1/8192 满幅。曲线与上图使用同一个 RC。')];
    result.facts = [['时间常数 τ', `${f(tau)} μs`], ['−3 dB 带宽', `${f(1e3 / (2 * Math.PI * tau))} kHz`], ['初始充电电流', `${f(1e3 / p.r)} μA`], ['半 LSB 建立', `${f(-Math.log(half) * tau)} μs`]];
  } else if (lesson === 'device') {
    result.conditions = 'VGS=0.8 V，VDS=0.9 V，VTH=0.45 V，W/L=20/1，λ=0.04 V⁻¹。选步时仅改变标注的端电压。';
    result.scope = '平方律模型，含沟道长度调制，忽略体效应、亚阈值、速度饱和与寄生。静态扫描横轴不是时间。';
    result.figures = [view(m!, 'transfer', '静态扫描'), { ...view(m!, 'iv', '静态扫描'), series: [m!.views.find(v => v.id === 'iv')!.series[1]] }];
    result.facts = [['过驱动 VOV', '0.350 V'], ['参考偏置', 'VDS > VOV：饱和区']];
  } else if (lesson === 'mos') {
    const a = mosModel(p);
    result.conditions = `VDD=1.8 V，VGS=${p.vgs} V，RD=${p.rd} kΩ，W/L=${p.width}/1，CL=${p.cl} pF。`;
    result.scope = 'DC 通过 MOS 方程和负载线共同求解；时间图对非线性静态输出加一阶 RC 近似，不是 MOS SPICE 瞬态。';
    result.figures = guide === 'bias' ? [fig('transfer', '同一负载下的 DC 工作点', '栅压 VGS / V', '漏压 VD / V', [line('VD（负载线解）', a.sweep)], 'RD 上电流等于 MOS 漏电流；选步标记沿静态扫描移动。', '静态扫描')] : [fig('signal', '偏置附近的反相响应', '时间 / μs', '相对偏置变化 / mV', [line('ΔVin', a.input), line('ΔVout', a.output, orange)], '100 kHz、10 mV 峰值输入；已去掉 DC 分量。负增益表现为反相，RC 带来额外相位滞后。')];
    if (guide === 'signal') result.figures[0].xDomain = [0, 10];
    result.facts = [['VD', `${f(a.vd)} V`], ['ID', `${f(a.id * 1e6)} μA`], ['局部增益', `${f(a.gain)} V/V`], ['工作区', a.region], ['VDS−VOV 饱和余量', `${f(a.vd - a.ov)} V`]];
  } else if (lesson === 'bias') {
    result.conditions = `Itail=${p.tail} μA，VOV=${p.ov} V，VCM=${p.vcm} V，镜像比例偏差 δ=${p.mismatch}%。`;
    result.scope = '器件图为 NMOS 差分对、PMOS 镜像和尾源。电流曲线理想化尾电流及比例失配，未求各漏端电压和有限 ro。';
    result.figures = [{ ...view(m!, 'pair', '静态扫描'), xDomain: [-100, 100] }, view(m!, 'mirror', '静态扫描')];
    result.facts = [['Vd=0 时 I₁ / I₂', `${f(p.tail / 2)} / ${f(p.tail / 2)} μA`], ['Vd=0 时 iout', `${f(p.tail * p.mismatch / 200)} μA`]];
  } else if (lesson === 'opamp') {
    const miller = opampModel({ ...p, mode: 0 }), ahuja = opampModel({ ...p, mode: 1 });
    result.conditions = `Cc=${p.cc} pF，CL=${p.cl} pF，宏模型 gmb=${p.gmb} mS；同一组宏模型参数对比两种补偿。`;
    result.scope = '电路图是可在实验页运行的 MOS 拓扑。这里的波形、增益和相位来自小信号宏模型，尚未按该 MOS 电路校准；也不是等功耗比较。不含压摆、噪声和 PVT。';
    result.figures = [
      { ...fig('step', '相同宏模型参数：闭环单位阶跃', '时间 / μs', '归一化输出', [line('普通 Miller', miller.step), line('Ahuja', ahuja.step, orange), line('目标', flat(0, 50, 1), grey, true)], '选择步骤只切换静态关注器件和读数位置；两条曲线始终保留，便于比较。'), xDomain: [0, 10] },
      { ...fig('gain', '环路增益：从低频走向交越', '频率 / Hz（对数）', '增益 / dB', [line('普通 Miller', miller.bode), line('Ahuja', ahuja.bode, orange)], '此处画 β=1 的开环增益，交越指幅度达到 0 dB。', '频率响应'), logX: true },
      { ...fig('phase', '环路相位：在各自交越处读 PM', '频率 / Hz（对数）', '相位 / °', [line('普通 Miller', miller.phase), line('Ahuja', ahuja.phase, orange)], '相位裕度必须在各自的单位增益频率读取，不是随便选一个频率相减。', '频率响应'), logX: true },
    ];
    result.facts = [['Miller 相位裕度', `${f(miller.pm, 1)}°`], ['Ahuja 相位裕度', `${f(ahuja.pm, 1)}°`], ['Miller / Ahuja 超调', `${f(miller.overshoot, 1)}% / ${f(ahuja.overshoot, 1)}%`]];
  } else if (lesson === 'noise') {
    result.conditions = `en=${p.en} nV/√Hz，fc=${p.corner} Hz，积分上限 B=${p.bw} kHz；信号 1 kHz、100 mV 峰值，G=${p.gain}，a₃=${p.cubic} V⁻²。`;
    result.scope = '噪声密度做解析积分，失真按明确的三阶多项式计算。时间图没有叠加随机噪声；离散谱线也不是随机瞬态 FFT。';
    result.figures = [view(m!, 'density', '噪声密度'), view(m!, 'wave', '时间波形'), view(m!, 'harmonics', '离散谐波')];
    result.facts = m!.metrics;
  } else if (lesson === 'sampling') {
    if (guide === 'hold') {
      const a = sampleParameters(p);
      result.topology = 'sample-hold';
      result.conditions = 'fs=100 kS/s，采集占空比 40%，R=10 kΩ，Cs=100 pF，输入满幅 1 V 阶跃。';
      result.scope = '时间图使用 RC 解析建立和理想开路保持，不含漏电、注入与抖动。混叠图是另一个独立理想采样例子。';
      result.figures = [fig('hold', '采集内建立，断开后冻结', '时间 / μs', '电压 / V', [line('Vin', flat(0, 10, 1), grey, true), line('Vhold', seq(0, 10, 501, t => 1 - Math.exp(-Math.min(t, a.acq) / a.tau)), orange)], '4 μs 之后的水平段保留了采集结束时的误差。'), fig('clocks', '开关时序与同一时间轴', '时间 / μs', '开关逻辑', [line('φacq', [{ x: 0, y: 1 }, { x: 4, y: 1 }, { x: 4, y: 0 }, { x: 10, y: 0 }])], '1=闭合采集，0=断开保持；逻辑电平不是指定的 MOS 栅极电压。'), fig('alias', '独立例子：70 kHz 与 30 kHz 在采样点重合', '时间 / μs', '电压 / V', [line('70 kHz', seq(0, 80, 801, t => .5 + .45 * Math.cos(2 * Math.PI * .07 * t))), line('30 kHz 混叠', seq(0, 80, 801, t => .5 + .45 * Math.cos(2 * Math.PI * .03 * t)), orange, true), line('理想采样点', seq(0, 80, 9, t => .5 + .45 * Math.cos(2 * Math.PI * .07 * t)), blue)], '采样点间连线仅帮助定位样本；fs=100 kS/s 时，两种余弦产生相同样本，无法仅凭样本区分。')];
      result.facts = [['τ / 采集时间', `${f(a.tau)} / ${f(a.acq)} μs`], ['保持残差', `${f(Math.exp(-a.acq / a.tau) * 1e3)} mV`], ['充分建立 kT/C rms', `${f(a.noise * 1e6)} μV`]];
    } else if (guide === 'charge') {
      result.topology = 'charge-transfer';
      result.conditions = 'Cs=10 pF，Cf=100 pF，Vin=0.5 V，初始 Vout=0；每周期两相间留死区。';
      result.scope = '理想电容、开关、虚地与瞬时建立；输出需允许负电压。阶跃只是电荷守恒的结果，未计算真实运放的建立速度。';
      result.figures = [fig('charge', '电容电压与输出的逐相变化', '归一化时间 / 周期', '电压 / V', [line('Cs 信号端电压', [{ x: 0, y: .5 }, { x: .55, y: .5 }, { x: .55, y: 0 }, { x: 1, y: 0 }, { x: 1, y: .5 }, { x: 1.55, y: .5 }, { x: 1.55, y: 0 }, { x: 2, y: 0 }]), line('Vout', [{ x: 0, y: 0 }, { x: .55, y: 0 }, { x: .55, y: -.05 }, { x: 1.55, y: -.05 }, { x: 1.55, y: -.1 }, { x: 2, y: -.1 }], orange)], 'φ1：0～0.45T；φ2：0.55～0.95T。每拍输出改变 −Cs·Vin/Cf。'), fig('phases', '非重叠两相', '归一化时间 / 周期', '开关逻辑', [line('φ1', principleStairs([{ x: 0, y: 1 }, { x: .45, y: 0 }, { x: 1, y: 1 }, { x: 1.45, y: 0 }, { x: 2, y: 0 }])), line('φ2', principleStairs([{ x: 0, y: 0 }, { x: .55, y: 1 }, { x: .95, y: 0 }, { x: 1.55, y: 1 }, { x: 1.95, y: 0 }, { x: 2, y: 0 }]), orange)], '任一相切换前，先关闭另一相；两个时钟不会同时为高。')];
      result.facts = [['每次转移电荷', 'Cs·Vin = 5 pC'], ['每拍输出增量', '−0.050 V']];
    } else {
      const c = cmfbDefaults, sensor = [{ cycle: 0, fb: cmfbBias }, ...cmfbSensorSamples(c)].slice(0, 9), closed = cmfbBehavior(c).slice(0, 17);
      result.conditions = '每支 Cs=1 pF，Ch=4 pF，Cp=0，VCMref=0.9 V，Vbias=0.65 V，初始共模偏移 +150 mV；两支完全匹配。';
      result.scope = '上图是固定输出扰动下的电荷共享检测器；下图另接增益 8、时间常数 2 拍的假设共模对象。两者不是同一次运行，检测器原理不能直接证明晶体管环路稳定。';
      result.figures = [fig('sensor', '开环检测器：固定 +150 mV 输出共模扰动', '更新次数 / 拍', 'Vfb / V', [line('Vfb 更新后', principleStairs(sensor.map(v => ({ x: v.cycle, y: v.fb }))))], 'α=2Cs/(2Cs+Ch)=1/3；首次 Vfb=0.65+0.15/3=0.70 V。每个点表示 φ2 共享完成后的值。', '离散电荷共享'), fig('closedcm', '独立闭环行为例子：平均输出被调回', '更新次数 / 拍', '共模电压 / V', [line('Vcm=(Vout+ + Vout−)/2', closed.map(v => ({ x: v.cycle, y: v.vcm })), orange), line('VCMref', flat(0, 16, c.cmrefV), grey, true)], '含有限环路增益，因此稳态不一定精确回到参考。连线辅助读序列，不是连续时间瞬态。', '闭环逐拍序列')];
      result.facts = [['检测 α', '1/3'], ['第一拍 Vfb', '0.700 V'], ['闭环理论残差', '+16.667 mV']];
    }
  } else if (lesson === 'comparator') {
    result.conditions = guide === 'regenerate' ? 'ΔVin=+0.2 mV，Vos=−0.5 mV，前放增益 10，再生 τ=2 ns，观察至 15 ns。' : 'Rref=1000 Ω，Cref=100 pF，一次抽取电荷 50 fC，初始压降 0.5 mV。';
    result.scope = '再生为前放种子加指数增长的行为近似，±0.5 V 是判决阈值限幅；参考支路独立，未耦合到比较器或建模缓冲器环路。';
    result.figures = [view(m!, guide === 'regenerate' ? 'regeneration' : 'reference', '时间波形')];
    if (guide === 'regenerate') {
      // Preserve the preamp/regeneration boundary exactly, rather than interpolating across a kink.
      const trace = result.figures[0].series[2], seed = 10 * (p.vdiff + p.offset) / 1000;
      result.figures[0].series[2] = { ...trace, points: [...trace.points.filter(v => v.x !== 1), { x: 1, y: seed }].sort((a, b) => a.x - b.x) };
    }
    result.facts = guide === 'regenerate' ? [['有效输入', '−0.300 mV：失调反转方向'], ['再生前放种子', '−3.000 mV']] : [['参考恢复 τ', '100.000 ns'], ['1τ 后残差', `${f(.5 / Math.E)} mV`]];
  } else if (lesson === 'dac') {
    result.conditions = '8 位二进制电容 DAC，dummy=1 单位，VREF=1 V；失配和 trim 均为零。';
    result.scope = '顶板先复位为 0 V，再浮置；初始底板全部接地。本例输出为电荷重分配 DC 值，没有 MOS 注入、寄生、有限 RC 或动态毛刺。';
    result.figures = [view(m!, 'transfer', '码扫描'), view(m!, 'dnl', '相邻码步长')];
    result.facts = [['单位 LSB', '1/256 V = 3.906 mV'], ['127 → 128', '0.496094 → 0.500000 V'], ['255 满码', '0.996094 V（不是 1 V）']];
  } else if (lesson === 'sar') {
    const conversion = sarConvert(.63, 0, dacWeights(0));
    const trials = [{ x: 0, y: 0 }, ...conversion.steps.map((s, i) => ({ x: i + 1, y: s.dac }))];
    const retained = [{ x: 0, y: 0 }, ...conversion.steps.map((s, i) => ({ x: i + 1, y: s.code / 256 }))];
    result.conditions = '8 位，Vin=0.630 V，VREF=1 V，零失调、零失配、零噪声；一次转换期间保持 Vin。';
    result.scope = '每一横坐标表示一次已经完成的比较，未展开位内 DAC 建立、比较器再生和数字传播；阶梯宽度不代表真实转换时间。';
    result.figures = [fig('search', '每一位的试探与保留结果', '已完成的比较 / 次', '电压 / V', [line('保持 Vin', flat(0, 8, .63), grey, true), line('本次试探 DAC', principleStairs(trials), orange), line('判决后保留 DAC', principleStairs(retained))], '第一次试探 0.5 V；第二次试探 0.75 V 但舍弃该位；最终码 161。', '逐位序列'), fig('residual', '比较器看到的试探残差', '比较序号', 'Vin−Vtrial / mV', [line('试探残差', conversion.steps.map((s, i) => ({ x: i + 1, y: s.residual * 1000 })), blue), line('判决零线', flat(1, 8, 0), grey, true)], '正残差保留当前位，负残差撤销当前位；曲线连线不表示位内模拟变化。', '逐位序列')];
    result.facts = [['最终码', '10100001₂ = 161'], ['保留 DAC', '0.628906 V'], ['量化余量', '1.094 mV < 1 LSB']];
    result.table = { columns: ['比较', '试探码', '试探 DAC / V', '决策', '保留码'], rows: conversion.steps.map((s, i) => [String(i + 1), s.trial.toString(2).padStart(8, '0'), f(s.dac, 6), s.keep ? '保留' : '撤销', String(s.code)]) };
  } else if (lesson === 'architectures') {
    result.conditions = '12 位，同一 10 MHz 时钟；Flash 延迟 2 拍，Pipeline 6 级，SAR 每转换 N+2=14 拍。';
    result.scope = '统一教学吞吐预算，忽略各架构实际可达到的时钟差异、功耗与校准；不是具体 ADC 数据手册。';
    result.figures = [fig('throughput', '同一时间内累计完成多少个样本', '经过的时钟 / 拍', '累计完成 / 样本', [line('Flash', principleStairs(seq(0, 30, 31, n => Math.max(0, n - 1)))), line('Pipeline', principleStairs(seq(0, 30, 31, n => Math.max(0, n - 5))), orange), line('SAR', principleStairs(seq(0, 30, 31, n => Math.floor(n / 14))), blue)], '假设 Flash 与 Pipeline 连续接受新输入；SAR 一次完成后才开始下一次。纵轴是样本数。', '吞吐时序')];
    result.facts = [['Flash 比较器数', '4095'], ['Pipeline 首次输出 / 间隔', '6 拍 / 1 拍'], ['SAR 首次输出 / 间隔', '14 拍 / 14 拍']];
  } else if (lesson === 'delta') {
    if (guide === 'loop') {
      const d = firstOrderDelta(p.amplitude, p.dc, p.osr), n = 64;
      result.conditions = `一阶 1 位 ΔΣ，输入 DC=${p.dc} V、正弦峰值 ${p.amplitude} V，反馈电平 ±1 V，OSR=${p.osr}；8192 点、相干 bin=5。`;
      result.scope = '实际逐拍非线性递推，先丢弃 1024 拍启动段；状态图展示有记忆的序列。频谱来自全部 8192 位的 FFT，不是白噪声代替量化器。';
      result.figures = [fig('bitstream', '输入与实际一位反馈输出', '观察窗口内的拍号', '电平 / V', [line('输入 x[n]', d.input.slice(0, n).map((y, x) => ({ x, y }))), line('量化 y[n]', principleStairs(d.output.slice(0, n).map((y, x) => ({ x, y }))), orange)], '每一拍先更新 s，再量化得 y；下拍使用此 y。数字电平用阶梯表示。', '逐拍序列'), fig('state', '同一批拍号：量化之前的累加状态', '观察窗口内的拍号', '累加状态 / V', [line('s[n]', d.state.slice(0, n).map((y, x) => ({ x, y })), blue), line('量化门限', flat(0, n - 1, 0), grey, true)], '状态非负输出 +1，否则输出 −1。连线帮助查看相邻拍，不是连续积分器波形。', '逐拍序列'), view(m!, 'spectrum', '实际码流频谱')];
      result.facts = [['进入第 0 拍的反馈', `${d.initialFeedback > 0 ? '+' : ''}${d.initialFeedback} V`], ['本窗口首拍状态', `${f(d.state[0])} V`], ['输出均值（全部点）', `${f(d.mean)} V`]];
      result.table = { columns: ['n', 'x[n]', 'y[n−1]', 's[n]', 'y[n]'], rows: d.input.slice(0, 9).map((x, n) => [String(n), f(x, 4), String(n ? d.output[n - 1] : d.initialFeedback), f(d.state[n], 4), String(d.output[n])]) };
    } else {
      result.conditions = `12 位独立 SAR 采集链，100 kS/s、N=1024、相干 bin=7；Cs=${p.cap} pF，采集 ${p.acq} μs，前端噪声 ${p.frontnoise} μV rms。`;
      result.scope = 'RC 冻结输入递推，独立随机源按 RSS 合成，再理想量化；固定随机种子 9031。该采集链与本章另一图解的 ΔΣ 环路独立。';
      result.figures = [view(m!, 'chain', '采样序列'), view(m!, 'chainfft', '实际序列频谱')];
      result.facts = [['模拟输入', '0.5 + 0.49 sin(2π·7n/1024) V'], ['数字重构', '(code+0.5)/4096 V']];
    }
  } else if (lesson === 'sram') {
    const a = simulateSramBehavior(p, p.mode), rows = a.rows;
    const column = (i: number) => rows.map(v => ({ x: v[0], y: v[i] }));
    result.conditions = `VDD=${p.vdd} V，WPD:WPG:WPU=${p.pd}:${p.pg}:${p.pu}，位线 ${p.cbl} fF，WL 高脉宽约 ${p.pulse} ns；${guide === 'read' ? '初值 Q=0，QB=1，执行读' : '初值 Q=1，QB=0，写入 0'}。`;
    result.scope = '六管平方律通道电流与显式节点/位线电容的行为数值求解，步长 1 ps。未建模工艺 PVT、器件失配、真实预充与感测器；交互实验可另跑 MOS SPICE 交叉核对。';
    result.figures = [fig('nodes', '存储状态：Q 与 QB', '时间 / ns', '电压 / V', [line('Q', column(1)), line('QB', column(2), orange)], '读要保持旧状态；写要在撤去访问和驱动后保持新状态。'), fig('bitlines', '访问通路：BL 与 BLB', '时间 / ns', '电压 / V', [line('BL', column(3)), line('BLB', column(4), orange)], '读时位线经单元电流缓慢分离；写时由理想位线驱动先置为互补数据。'), fig('controls', '控制时序：WL 与预充有效 PRE', '时间 / ns', '电压 / V', [line('WL', column(5), blue), line('PRE（高有效）', column(6), grey)], '此 PRE 高有效；外围电路平台另用低有效 PREb。结束后未执行下一次预充。')];
    result.facts = [['最终 Q 位', String(a.measurement.finalBit)], [guide === 'read' ? '旧数据保留' : '反向写入', guide === 'read' ? (a.measurement.retained ? '通过本模型' : '未通过本模型') : (a.measurement.writeSucceeded ? '通过本模型' : '未通过本模型')], ['读低节点最大上抬', `${f(a.measurement.lowRise * 1e3)} mV`]];
  } else {
    const d = digitalModel(p);
    if (guide === 'gate') {
      result.conditions = `反相器，VDD=${p.vdd} V，Wn=${p.wn} μm，Wp/Wn=${p.ratio}，CL=${p.load} fF；A 在 1 ns 上升、4 ns 下降。`;
      result.scope = '等效导通电阻与 CL 的分段 RC 响应，理想输入阶跃，不含短路电流、输入斜率、寄生和真实门延迟的全部依赖。静态器件状态随步骤更新。';
      const out = (t: number) => t < 1 ? p.vdd : t < 4 ? p.vdd * Math.exp(-(t - 1) / d.tauFall) : p.vdd - (p.vdd - p.vdd * Math.exp(-3 / d.tauFall)) * Math.exp(-(t - 4) / d.tauRise);
      result.figures = [fig('gate', '输入翻转引发输出充放电', '时间 / ns', '电压 / V', [line('A', principleStairs([{ x: 0, y: 0 }, { x: 1, y: p.vdd }, { x: 4, y: 0 }, { x: 10, y: 0 }]), grey, true), line('Y', seq(0, 10, 1001, out), orange), line('50% VDD', flat(0, 10, p.vdd / 2), blue, true)], '下降到 VDD/2 的时刻减去 1 ns，就是这个 RC 模型的 tPHL。')];
      result.stepMarks = { 2: { gate: 1 + d.phl } };
      result.facts = [['τfall / τrise', `${f(d.tauFall)} / ${f(d.tauRise)} ns`], ['tPHL', `${f(d.phl)} ns`], ['50% 输出下降时刻', `${f(1 + d.phl)} ns`]];
    } else {
      result.conditions = 'T=2 ns，偏斜 s=0；clock-to-Q 最小/最大 0.06/0.15 ns，组合延迟最小/最大 0.20/1.00 ns；setup=0.12 ns，hold=0.05 ns，setup/hold 不确定度 0.05/0.08 ns。';
      result.scope = '最早与最晚数据到达是两种路径预算，不能当成同一次门级运行的两根信号；理想逻辑跳变只标出到达时刻，不证明模拟斜率或跨时钟域可靠性。';
      result.figures = [fig('timing', '同一发射沿：最早与最晚到达', '时间 / ns', '归一化逻辑', [line('时钟', principleStairs([{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 2, y: 1 }, { x: 2.4, y: 1 }]), grey, true), line('最早新数据', principleStairs([{ x: 0, y: 0 }, { x: .26, y: 1 }, { x: 2.4, y: 1 }])), line('最晚新数据', principleStairs([{ x: 0, y: 0 }, { x: 1.15, y: 1 }, { x: 2.4, y: 1 }]), orange)], '允许的新数据到达窗口：hold 截止 0.13 ns 之后、setup 截止 1.83 ns 之前；最早和最晚均落在窗口内。', '路径时序预算')];
      result.facts = [['Hold 截止 / 最早到达', '0.130 / 0.260 ns'], ['最晚到达 / Setup 截止', '1.150 / 1.830 ns'], ['Setup / Hold 裕量', `${f(d.setup)} / ${f(d.hold)} ns`]];
    }
  }
  return result;
}

const mit = ['MIT 6.012 · MOS、放大器与 CMOS 瞬态', 'https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2009/pages/lecture-notes/'];
const adi = (n: string, title: string) => [title, `https://www.analog.com/media/en/training-seminars/tutorials/MT-${n}.pdf`];
export const principleSources: Record<LessonId, string[][]> = {
  folded:[['偏置、电流镜与 replica bias 原理',biasSource],['CMFB 检测与稳定性课程讲义',foldedSources.cmfb],['全差分 folded-cascode 设计验算方法',foldedSources.design]],
  intro: [mit], device: [mit], mos: [mit], bias: [mit],
  opamp: [['Ahuja · 原始论文与拓扑出处', 'https://doi.org/10.1109/JSSC.1983.1052012']],
  noise: [adi('003', 'ADI MT-003 · SNR、SINAD、THD')],
  sampling: [adi('002', 'ADI MT-002 · 采样与混叠'), ['SC 与共模反馈 · 课程讲义', cmfbLectureUrl]],
  comparator: [adi('021', 'ADI MT-021 · SAR 转换中的比较与保持')],
  dac: [adi('021', 'ADI MT-021 · 电容 DAC 与逐次逼近')], sar: [adi('021', 'ADI MT-021 · SAR 工作过程')],
  architectures: [adi('020', 'ADI MT-020 · Flash'), adi('021', 'ADI MT-021 · SAR')],
  delta: [adi('022', 'ADI MT-022 · ΔΣ 转换基础')],
  sram: [['Harris · SRAM 单元、读写与外围', 'https://pages.hmc.edu/harris/class/e158/lect15-sram.pdf']], digital: [mit],
};
