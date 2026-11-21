import type { LessonId, Params, Point } from './models.ts';
import { dacWeights, mosModel, opampModel, sarConvert } from './models.ts';
import { architectureRows, dacReference, deviceCurrent, firstOrderDelta, noiseBudget, pairCurrents, sampleParameters } from './extraModels.ts';
import { simulateSramBehavior, sramDisplayRows } from './sram.ts';
import { digitalModel, gateNames, logicValue, sarControlTrace } from './digital.ts';
import { cmfbBehavior, cmfbBias, cmfbParameters } from './cmfb.ts';
import type { CmfbConfig } from './cmfb.ts';

export const motionColors = ['var(--trace-primary)', 'var(--trace-secondary)', 'var(--trace-blue)', 'var(--trace-violet)'];
export type MotionTrace = { label: string; unit: string; points: Point[]; color: string };
export type MotionValue = { label: string; value: string };
export type MotionBlock = { label: string; value: string; level?: number; active?: boolean };
export type MotionFrame = { headline: string; detail: string; values: MotionValue[]; blocks: MotionBlock[]; phase?: number; bits?: string[]; bit?: number; resolved?: number };
export type MotionDemo = {
  id: string; title: string; description: string; scope: string; kind: string; axis: string; unit: string; end: number;
  stops: { at: number; label: string }[]; traces: MotionTrace[]; frame: (x: number) => MotionFrame;
};
const fmt = (v: number, unit = '', digits = 3) => `${Math.abs(v) < .5 * 10 ** -digits ? (0).toFixed(digits) : v.toFixed(digits)}${unit ? ' ' + unit : ''}`;
const value = (label: string, v: number, unit = '', digits = 3): MotionValue => ({ label, value: fmt(v, unit, digits) });
const block = (label: string, v: string, level = .5, active = true): MotionBlock => ({ label, value: v, level, active });
const seq = (end: number, fn: (x: number) => number, n = 601): Point[] => Array.from({ length: n }, (_, i) => ({ x: i * end / (n - 1), y: fn(i * end / (n - 1)) }));
const trace = (label: string, unit: string, points: Point[], i = 0): MotionTrace => ({ label, unit, points, color: motionColors[i % motionColors.length] });
const stops = (xs: number[], end: number, label: (x: number, i: number) => string) => [...new Set([0, ...xs.filter(x => x > 0 && x < end), end])].sort((a, b) => a - b).map((at, i) => ({ at, label: label(at, i) }));
export function motionSample(points: Point[], x: number): number {
  let lo = 0, hi = points.length - 1;
  if (x <= points[0].x) return points[0].y;
  if (x >= points[hi].x) return points[hi].y;
  while (lo + 1 < hi) { const mid = (lo + hi) >>> 1; if (points[mid].x <= x) lo = mid; else hi = mid; }
  const a = points[lo], b = points[hi];
  return b.x === a.x ? b.y : a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
}
export const motionVariants: Partial<Record<LessonId, { id: string; label: string }[]>> = {
  opamp: [{ id: 'short', label: '前 5 μs' }, { id: 'long', label: '完整 50 μs' }],
  noise: [{ id: 'integrate', label: '噪声带宽积分' }, { id: 'distortion', label: '非线性波形' }],
  sampling: [{ id: 'track', label: '采集 → 保持' }, { id: 'step', label: '满幅建立' }, { id: 'charge', label: '两相电荷转移' }],
  comparator: [{ id: 'regenerate', label: '比较器再生' }, { id: 'reference', label: '参考源恢复' }],
  digital: [{ id: 'gate', label: '门电路传播' }, { id: 'controller', label: 'SAR → SRAM 数据传输' }],
};

export function buildMotionDemo(id: LessonId, p: Params, variant = motionVariants[id]?.[0].id): MotionDemo {
  if(id==='folded')throw new Error('折叠共源共栅章节采用手动图解与独立波形。');
  if (id === 'intro') {
    const tau = p.r * p.c * .001, end = Math.max(6 * tau, p.measure * 1.1), out = (t: number) => p.amplitude * -Math.expm1(-t / tau);
    return { id, title: '电容怎样逐渐充到目标电压', kind: 'rc', axis: '时间', unit: 'μs', end,
      description: '观察电流逐渐减小，以及电容电压、建立残差的同步变化。', scope: '理想 RC 解析解；初始电容为 0 V，阶跃在 t=0 加入。',
      stops: stops([tau, 2 * tau, 4 * tau, p.measure], end, x => x === 0 ? '加阶跃' : x === end ? '观察结束' : x === p.measure ? '指定观测点' : `${fmt(x / tau, 'τ', 1)}`),
      traces: [trace('Vin', 'V', seq(end, () => p.amplitude)), trace('Vc', 'V', seq(end, out), 1)],
      frame: t => { const vc = out(t); return { headline: t === 0 ? '阶跃刚加入，电容电压连续' : `已建立 ${fmt(vc / p.amplitude * 100, '%', 2)}`,
        detail: '电容不能瞬间改变电压。压差减小使电阻电流减小，输出渐近目标值。', values: [value('Vc', vc, 'V'), value('电阻电流', (p.amplitude - vc) / p.r * 1000, 'μA'), value('相对残差', (1 - vc / p.amplitude) * 100, '%'), value('t / τ', t / tau)],
        blocks: [block('Vin', fmt(p.amplitude, 'V'), 1), block(`R = ${p.r} kΩ`, fmt((p.amplitude - vc) / p.r * 1000, 'μA'), 1 - vc / p.amplitude), block(`C = ${p.c} pF`, fmt(vc, 'V'), vc / p.amplitude)] }; },
    };
  }
  if (id === 'device') {
    const end = 1, gate = (x: number) => .2 + (p.vgs - .2) * x, current = (x: number) => deviceCurrent(gate(x), p.vds, p.width, p.lambda) * 1e6;
    return { id, title: '从截止到导通：沿栅压扫描工作点', kind: 'mos', axis: '准静态扫描进度', unit: '', end,
      description: `保持 VDS=${p.vds} V，VGS 从 0.2 V 扫到当前设定 ${p.vgs} V。`, scope: '准静态平方律扫描，横轴是电压，不是器件开通时间；阈值 0.45 V，无亚阈值模型。',
      stops: stops([.25 / (p.vgs - .2), (p.vds + .25) / (p.vgs - .2)], end, x => x === 0 ? '开始扫描' : x === end ? '当前设定' : Math.abs(gate(x) - .45) < 1e-9 ? '跨过阈值' : '进入三极管区'),
      traces: [trace('ID', 'μA', seq(end, current), 1)], frame: x => { const vg = gate(x), ov = vg - .45, a = current(x), region = ov <= 0 ? '截止区' : p.vds >= ov ? '饱和区' : '三极管区'; return {
        headline: `${region} · VGS=${fmt(vg, 'V')}`, detail: ov <= 0 ? '本教学模型把阈值以下电流设为零。' : p.vds >= ov ? 'VDS ≥ VGS−VTH；沟道长度调制仍使电流随 VDS 改变。' : 'VDS < VGS−VTH，不能继续套用饱和区电流公式。',
        values: [value('VGS', vg, 'V'), value('VDS', p.vds, 'V'), value('Vov', ov, 'V'), value('ID', a, 'μA')], blocks: [block('栅极', fmt(vg, 'V'), vg / 1.2), block(region, fmt(a, 'μA'), Math.min(1, a / Math.max(1, current(end))), a > 0), block('源极', '0 V', 0)] }; },
    };
  }
  if (id === 'mos') {
    const m = mosModel(p), end = 20;
    return { id, title: '共源级：输入变化怎样成为反相输出', kind: 'mos', axis: '时间', unit: 'μs', end,
      description: '同步观察栅极交流输入和漏极交流输出；负载电容会限制跟随速度。', scope: '复用本章有限 RC 瞬态数值模型；100 kHz 正弦，各波形减去自身静态工作点。',
      stops: stops([2.5, 5, 7.5, 10, 12.5, 15, 17.5], end, x => fmt(x, 'μs', 1)), traces: [trace('Vin AC', 'mV', m.input), trace('Vout AC', 'mV', m.output, 1)],
      frame: t => { const vi = motionSample(m.input, t), vo = motionSample(m.output, t); return { headline: `栅极 ${vi >= 0 ? '+' : ''}${fmt(vi, 'mV')} · 漏极 ${vo >= 0 ? '+' : ''}${fmt(vo, 'mV')}`,
        detail: `静态工作区：${m.region}。输出取自本章数值曲线，含负载 RC 的有限跟随；大幅输入还可能失真。`, values: [value('Vin AC', vi, 'mV'), value('Vout AC', vo, 'mV'), value('瞬时栅压', p.vgs + vi / 1000, 'V'), value('瞬时漏压', m.vd + vo / 1000, 'V')],
        blocks: [block('栅极 Vin', fmt(p.vgs + vi / 1000, 'V'), (p.vgs + vi / 1000) / 1.8), block('共源 MOS', m.region, .5, m.region !== '截止区'), block('漏极 / CL', fmt(m.vd + vo / 1000, 'V'), (m.vd + vo / 1000) / 1.8)] }; },
    };
  }
  if (id === 'bias') {
    const end = 200, diff = (x: number) => x - 100;
    const currents = (x: number) => pairCurrents(diff(x) / 1000, p.tail * 1e-6, p.ov).map(v => v * 1e6);
    return { id, title: '差分输入怎样把尾电流转向两支路', kind: 'pair', axis: 'Vd + 100 mV', unit: 'mV', end,
      description: '将差分输入从 −100 mV 扫到 +100 mV；单步可停在当前设定值。', scope: '准静态扫描，非偏置启动瞬态；理想尾电流及两输入管饱和假设。镜像误差单独作用于输出。',
      stops: stops([100, p.vdiff + 100], end, x => x === p.vdiff + 100 ? '当前差分输入' : `${fmt(diff(x), 'mV', 0)}`),
      traces: [trace('I₁', 'μA', seq(end, x => currents(x)[0])), trace('I₂', 'μA', seq(end, x => currents(x)[1]), 1)],
      frame: x => { const [a, b] = currents(x), headroom = p.vcm - .45 - Math.sqrt(Math.max(0, p.ov ** 2 - (diff(x) / 1000) ** 2 / 4)) - .15; return {
        headline: `Vd=${fmt(diff(x), 'mV', 1)} · I₁+I₂=${fmt(a + b, 'μA', 1)}`, detail: headroom < 0 ? '尾管余量不足：当前理想尾电流假设不成立，显示结果不能代表真实偏置。' : '两支路总电流保持不变，电流重新分配。镜像失配使差分输出零点偏移。',
        values: [value('I₁', a, 'μA'), value('I₂', b, 'μA'), value('镜像差分输出', a * (1 + p.mismatch / 100) - b, 'μA'), value('尾管余量', headroom, 'V')],
        blocks: [block('左支路 I₁', fmt(a, 'μA'), a / p.tail), block('尾电流源', fmt(p.tail, 'μA'), 1), block('右支路 I₂', fmt(b, 'μA'), b / p.tail)] }; },
    };
  }
  if (id === 'opamp') {
    const a = opampModel({ ...p, mode: 0 }), b = opampModel({ ...p, mode: 1 }), end = variant === 'long' ? 50 : 5;
    return { id, title: 'Miller / Ahuja：同一阶跃，同步建立', kind: 'opamp', axis: '时间', unit: 'μs', end,
      description: `Cc=${p.cc} pF，CL=${p.cl} pF；拖动同一个时刻比较超调与残差。`, scope: '复用本章 gm-R-C 闭环小信号模型，归一化单位阶跃；不是下面 MOS SPICE 的大信号波形。',
      stops: stops([.1, .5, 1, a.settling ?? end, b.settling ?? end], end, x => x === 0 ? '加入阶跃' : x === end ? '窗口末端' : x === a.settling ? 'Miller 2% 建立' : x === b.settling ? 'Ahuja 2% 建立' : fmt(x, 'μs', 2)),
      traces: [trace('Miller', 'V/V', a.step.filter(v => v.x <= end)), trace('Ahuja', 'V/V', b.step.filter(v => v.x <= end), 1)],
      frame: t => { const va = motionSample(a.step, t), vb = motionSample(b.step, t); return {
        headline: `t=${fmt(t, 'μs')} · 同时观察两条反馈路径`, detail: '普通 Miller 的 Cc 跨接高阻节点与输出；Ahuja 经电流缓冲器反馈。光点表示补偿路径，不代表实际电容电流幅度或方向。',
        values: [value('Miller 输出', va, 'V/V'), value('Ahuja 输出', vb, 'V/V'), value('Miller 对最终值残差', (va / a.dc - 1) * 100, '%'), value('Ahuja 对最终值残差', (vb / b.dc - 1) * 100, '%')],
        blocks: [block('普通 Miller', fmt(va, 'V/V'), va), block('Ahuja', fmt(vb, 'V/V'), vb)] }; },
    };
  }
  if (id === 'noise') {
    if (variant === 'distortion') {
      const end = 2, input = (t: number) => p.amplitude / 1000 * Math.sin(2 * Math.PI * t), linear = (t: number) => p.gain * input(t), distorted = (t: number) => p.gain * (input(t) - p.cubic * input(t) ** 3);
      return { id: id + '-distortion', title: '沿正弦周期看三阶压缩', kind: 'flow', axis: '时间', unit: 'ms', end,
        description: '输入峰值附近的压缩最明显，零点附近变化较小。', scope: '确定性多项式 y=G(x−a₃x³)，1 kHz 输入；没有叠加随机噪声。', stops: stops([.25, .5, .75, 1, 1.25, 1.5, 1.75], end, x => fmt(x, 'ms', 2)),
        traces: [trace('线性输出', 'V', seq(end, linear)), trace('三阶输出', 'V', seq(end, distorted), 1)], frame: t => ({ headline: '观察峰值压缩如何累积成谐波', detail: '切换到带宽积分可单独理解噪声。失真波形与随机噪声属于不同现象。', values: [value('输入', input(t) * 1000, 'mV'), value('线性输出', linear(t), 'V'), value('实际多项式输出', distorted(t), 'V'), value('压缩差值', (linear(t) - distorted(t)) * 1000, 'mV')], blocks: [block('正弦输入', fmt(input(t) * 1000, 'mV')), block('三阶非线性', `a₃=${p.cubic}`), block('输出', fmt(distorted(t), 'V'))] }),
      };
    }
    const end = Math.log10(p.bw * 1000 / 10), integral = (x: number) => p.en * 1e-3 * Math.sqrt(10 * (10 ** x - 1) + p.corner * Math.log(10 ** x));
    return { id, title: '噪声怎样随积分带宽累积', kind: 'flow', axis: 'log₁₀(f / 10 Hz)', unit: '', end,
      description: '频率上限逐渐扩大，先累加噪声功率，再开平方得到 rms。', scope: '10 Hz 至 B 的白噪声与 1/f 解析积分；不是时间波形或随机瞬态仿真。', stops: stops([1, 2, 3, Math.log10(Math.max(10, p.corner) / 10)], end, x => fmt(10 * 10 ** x, 'Hz', 0)),
      traces: [trace('累计输入 rms', 'μV', seq(end, integral)), trace('累计输出 rms', 'μV', seq(end, x => p.gain * integral(x)), 1)], frame: x => ({ headline: `积分上限 ${fmt(10 * 10 ** x, 'Hz', 0)}`, detail: '白噪声功率随带宽线性增加；1/f 项按对数累积。增益同时放大信号与输入参考噪声。', values: [value('积分上限', 10 * 10 ** x, 'Hz', 0), value('输入 rms', integral(x), 'μV'), value('输出 rms', p.gain * integral(x), 'μV'), value('总预算输入 rms', noiseBudget(p).inputRms * 1e6, 'μV')], blocks: [block('白噪声 + 1/f', `${p.en} nV/√Hz`), block('功率积分 → √', fmt(integral(x), 'μV'), x / end), block(`G=${p.gain}`, fmt(p.gain * integral(x), 'μV'))] }),
    };
  }
  if (id === 'sampling') {
    const a = sampleParameters(p);
    if (variant === 'charge') {
      const vin = .8, gain = p.cap / 100, output = (x: number) => x >= .6 ? -gain * vin : 0;
      return { id: id + '-charge', title: 'φ1 存下输入电荷，φ2 送入反馈电容', kind: 'charge', axis: '示意周期进度', unit: 'T', end: 1,
        description: `Cs=${p.cap} pF，Cf=100 pF；示例冻结 Vin=0.8 V。`, scope: '理想反相开关电容积分器的一次增量演示；两相和死区是示意比例，无相内建立、注入与 OTA 摆幅限制。', stops: [{ at: 0, label: 'φ1 采入' }, { at: .45, label: '死区' }, { at: .6, label: 'φ2 转移' }, { at: .95, label: '保持' }, { at: 1, label: '周期结束' }],
        traces: [trace('Cs 上的信号电荷', 'pC', [{ x: 0, y: p.cap * vin }, { x: .6, y: p.cap * vin }, { x: .6, y: 0 }, { x: 1, y: 0 }]), trace('ΔVout', 'V', [{ x: 0, y: 0 }, { x: .6, y: 0 }, { x: .6, y: -gain * vin }, { x: 1, y: -gain * vin }], 1)],
        frame: x => { const phase = x < .45 ? 1 : x < .6 || x >= .95 ? 0 : 2; return { phase, headline: phase === 1 ? 'φ1：输入接入 Cs，存下信号电荷' : phase === 2 ? 'φ2：Cs 放电，积分器输出产生负向增量' : '非重叠死区 / 保持：两路断开', detail: 'Q=Cs·Vin，ΔVout=−Q/Cf。两相不能同时闭合；这里用理想开关瞬间更新电荷状态。', values: [value('Vin 示例', vin, 'V'), value('采入电荷', p.cap * vin, 'pC'), value('ΔVout', output(x), 'V'), value('Cs/Cf', gain)], blocks: [block('输入', '0.800 V', 1, phase === 1), block('Cs', x < .6 ? fmt(p.cap * vin, 'pC') : '0 pC', x < .6 ? 1 : 0), block('Cf / 积分器', fmt(output(x), 'V'), x >= .6 ? 1 : 0, phase === 2)] }; },
      };
    }
    const step = variant === 'step', cycles = step ? 1 : 4, end = cycles * a.period, starts = [.5], targets: number[] = [];
    if (step) starts[0] = 0;
    for (let k = 0; k < cycles; k++) { targets.push(step ? 1 : .5 + .45 * Math.cos(2 * Math.PI * p.fin * k * a.period / 1000)); starts.push(targets[k] + (starts[k] - targets[k]) * a.alpha); }
    const sample = (t: number) => { const k = Math.min(cycles - 1, Math.floor(t / a.period)), local = t - k * a.period, target = targets[k], vc = target + (starts[k] - target) * Math.exp(-Math.min(local, a.acq) / a.tau); return { k, local, target, vc, closed: t < end && local < a.acq - 1e-9 }; };
    const edges = Array.from({ length: cycles }, (_, k) => [k * a.period, k * a.period + a.acq]).flat();
    const times = [...new Set([...seq(end, x => x).map(v => v.x), ...edges])].sort((x, y) => x - y);
    return { id: id + (step ? '-step' : ''), title: step ? '满幅阶跃：开关断开前建立了多少' : '采集时跟随，断开后保持', kind: 'sampling', axis: '时间', unit: 'μs', end,
      description: `Ts=${fmt(a.period, 'μs')}，tacq=${fmt(a.acq, 'μs')}，RC=${fmt(a.tau, 'μs')}。`, scope: '输入在每次采集窗口内冻结为窗口起点值，闭合期间按 RC 解析解建立；关断后理想保持。不含孔径内连续输入变化、漏电和注入。',
      stops: stops(edges, end, x => x === end ? '观察结束' : `${Math.floor(x / a.period) + 1}：${Math.abs(x / a.period - Math.round(x / a.period)) < 1e-8 ? '开始采集' : '关断保持'}`),
      traces: [trace('冻结的采集目标', 'V', Array.from({ length: cycles }, (_, k) => [{ x: k * a.period, y: targets[k] }, { x: (k + 1) * a.period, y: targets[k] }]).flat()), trace('Vc', 'V', times.map(x => ({ x, y: sample(x).vc })), 1), trace('采集开关', '0/1', edges.flatMap((x, i) => [{ x, y: i % 2 ? 1 : 0 }, { x, y: i % 2 ? 0 : 1 }]).concat([{ x: end, y: 0 }]), 2)],
      frame: t => { const q = sample(t); return { phase: q.closed ? 1 : 0, headline: `${q.closed ? '开关闭合 · RC 建立' : '开关断开 · 电压保持'} · 样本 ${q.k}`,
        detail: q.closed ? '输入与电容仍有压差，电容继续建立；缩短采集窗口会留下更大残差。' : '断开时的电压被保存。保持不会补偿采集阶段已留下的误差。', values: [value('冻结目标', q.target, 'V'), value('Vc', q.vc, 'V'), value('瞬时误差', (q.target - q.vc) / a.lsb, 'LSB'), value('窗口内时间', Math.min(q.local, a.acq), 'μs')], blocks: [block('采集输入', fmt(q.target, 'V'), q.target, q.closed), block(`R=${p.ron} kΩ`, q.closed ? '导通' : '断开', .5, q.closed), block(`Cs=${p.cap} pF`, fmt(q.vc, 'V'), q.vc)] }; },
    };
  }
  if (id === 'comparator') {
    if (variant === 'reference') {
      const tau = p.rref * p.cref * .001, end = Math.max(5 * tau, p.deadline), peak = p.charge / p.cref, drop = (t: number) => peak * Math.exp(-t / tau);
      return { id: id + '-reference', title: '抽取电荷后，参考电压怎样恢复', kind: 'rc', axis: '时间', unit: 'ns', end, description: '初始压降由 ΔQ/Cref 决定，恢复快慢由 Rref·Cref 决定。', scope: '独立参考 RC 模型；压降不注入上方比较器，未包含参考缓冲器环路。', stops: stops([tau, p.deadline, 3 * tau], end, x => x === 0 ? '抽取电荷' : x === p.deadline ? '判决时限' : fmt(x, 'ns', 2)), traces: [trace('参考压降', 'mV', seq(end, drop), 1)], frame: t => ({ headline: `剩余压降 ${fmt(drop(t), 'mV')}`, detail: '增大 Cref 会减小初始压降，同时增大 RC 恢复时间常数，需要同时观察两个效应。', values: [value('压降', drop(t), 'mV'), value('初始 ΔQ/Cref', peak, 'mV'), value('τref', tau, 'ns'), value('t / τref', t / tau)], blocks: [block('理想参考', '1 V', 1), block(`Rref=${p.rref} Ω`, '恢复电流', peak > 0 ? drop(t) / peak : 0), block(`Cref=${p.cref} pF`, fmt(1 - drop(t) / 1000, 'V'), 1 - drop(t) / 1000)] }) };
    }
    const seed = (p.vdiff + p.offset) / 100, end = p.deadline;
    const output = (t: number) => t < 1 ? seed * t : Math.max(-.5, Math.min(.5, seed * Math.exp(Math.min(100, (t - 1) / p.tau))));
    const delay = seed === 0 ? Infinity : 1 + p.tau * Math.max(0, Math.log(.5 / Math.abs(seed)));
    return { id, title: '微小差分怎样被正反馈放大成判决', kind: 'flow', axis: '时间', unit: 'ns', end,
      description: '先前置放大，再指数再生；接近零差分时可能来不及判决。', scope: '固定 10 倍、1 ns 前放与指数再生，±0.5 V 为判决阈值；不是 StrongARM MOS 动态仿真。', stops: stops([1, delay], end, x => x === 0 ? '前放开始' : x === 1 ? '再生开始' : x === delay ? '到达阈值' : '时限到达'), traces: [trace('输出差分', 'V', seq(end, output), 1)],
      frame: t => { const decided = t >= delay, y = output(t), decision = decided ? seed > 0 ? '1' : '0' : '未决'; return { headline: t < 1 ? '前放建立再生种子' : decided ? `判决 ${decision}${Math.sign(seed) !== Math.sign(p.vdiff) ? ' · 失调可能反转结果' : ''}` : '再生中，尚未到达逻辑阈值', detail: seed === 0 ? '有效差分严格为零：无噪声理想模型保持亚稳，不强行给出 0 或 1。' : '完成再生不代表判决正确，还要检查有效输入与真实输入的符号是否一致。', values: [value('真实 ΔVin', p.vdiff, 'mV'), value('ΔVin + Vos', p.vdiff + p.offset, 'mV'), value('输出差分', y, 'V'), { label: '输出判决', value: decision }], blocks: [block('前置放大', fmt(seed, 'V'), Math.abs(seed) / .1, t < 1), block('正反馈再生', fmt(y, 'V'), Math.abs(y) * 2, t >= 1 && !decided), block('判决锁存', decision, decided ? 1 : 0, decided)] }; },
    };
  }
  if (id === 'dac') {
    const d = dacReference(p), code = (t: number) => { const n = Math.min(8, Math.floor(t)); return p.code & (n ? (255 << (8 - n)) & 255 : 0); };
    return { id, title: '按权重接入电容，看输出如何叠加', kind: 'dac', axis: '已接入位组数', unit: '组', end: 8,
      description: '从 MSB 到 LSB 展开当前码的权重贡献，包含当前固定失配和 MSB 修调。', scope: '为讲解而逐组接入；实际 DAC 可以并行切换。电荷重分配按理想瞬时完成，不据此推算建立时间或毛刺。', stops: stops([1, 2, 3, 4, 5, 6, 7], 8, x => x === 0 ? '全清零' : `接入 b${8 - x}`),
      traces: [trace('VDAC', 'V', Array.from({ length: 9 }, (_, i) => i ? [{ x: i, y: d.outputs[code(i - 1)] }, { x: i, y: d.outputs[code(i)] }] : [{ x: 0, y: 0 }]).flat(), 1)],
      frame: t => { const n = Math.min(8, Math.floor(t)), partial = code(t); return { headline: n < 8 ? `已接入 ${n}/8 组 · 下一组 b${7 - n}` : `当前码 ${p.code} 的权重已全部接入`, detail: '亮色表示接 VREF，暗色表示接地。下方电压使用实际失配权重计算，而非理想 D/256。', values: [{ label: '目标码', value: p.code.toString(2).padStart(8, '0') }, { label: '已接入码', value: partial.toString(2).padStart(8, '0') }, value('当前输出', d.outputs[partial], 'V', 5), value('目标输出', d.outputs[p.code], 'V', 5)], bits: Array.from({ length: 8 }, (_, i) => i < n ? String((partial >> (7 - i)) & 1) : '·'), resolved: n, bit: 7 - n, blocks: d.weights.map((w, i) => block(`b${7 - i}`, fmt(w, 'Cu', 2), (partial >> (7 - i)) & 1, i < n)) }; },
    };
  }
  if (id === 'sar') {
    const s = sarConvert(p.vin, p.offset / 1000, dacWeights(p.mismatch));
    const state = (t: number) => { const i = Math.min(7, Math.floor(t)), committed = t >= 8 || t - i >= .6 - 1e-9, r = s.steps[i], n = i + Number(committed); return { r, i, n, committed, code: committed ? r.code : i ? s.steps[i - 1].code : 0 }; };
    const points = Array.from({ length: 8 }, (_, i) => [{ x: i, y: s.steps[i].dac }, { x: i + 1, y: s.steps[i].dac }]).flat();
    return { id, title: 'DAC 试探 → 比较 → 寄存器更新', kind: 'sar', axis: '位判决周期进度', unit: '拍', end: 8,
      description: '按当前参数回放完整转换：先置试探位，再比较更新。上方“下一位”用于独立的逐位预测练习。', scope: '复用本章静态 SAR 判决与失配权重；每拍前 60% 画作 DAC 等待、后 40% 画作比较更新，仅为因果时序示意。采样噪声只用于动态 FFT。', stops: stops(Array.from({ length: 8 }, (_, i) => [i, i + .6]).flat(), 8, x => x === 8 ? '码有效' : `b${7 - Math.floor(x)} ${Number.isInteger(x) ? '试探' : '判决'}`),
      traces: [trace('保持 Vin + Vos', 'V', [{ x: 0, y: p.vin + p.offset / 1000 }, { x: 8, y: p.vin + p.offset / 1000 }]), trace('试探 DAC', 'V', points, 1)],
      frame: t => { const q = state(t); return { headline: t >= 8 ? `转换完成：${s.code}` : `b${q.r.bit} · ${q.committed ? q.r.keep ? '比较后保留 1' : '比较后清除 0' : '置试探位，等待 DAC'}`, detail: '光点沿采样保持、DAC、比较器、SAR 寄存器推进。比较器使用 Vin+Vos−VDAC 的符号，寄存器在判决之后更新。', values: [value('保持 Vin', p.vin, 'V'), value('试探 DAC', q.r.dac, 'V', 5), value('残差', q.r.residual * 1000, 'mV'), { label: '已确认码', value: q.code.toString(2).padStart(8, '0') }], bits: Array.from({ length: 8 }, (_, i) => i < q.n ? String((q.code >> (7 - i)) & 1) : '·'), resolved: q.n, bit: q.r.bit, phase: q.committed ? 2 : 1,
        blocks: [block('采样保持', fmt(p.vin, 'V'), p.vin, false), block('DAC 试探', String(q.r.trial), q.r.dac, !q.committed), block('比较器', q.committed ? q.r.keep ? '保留' : '清除' : '等待', .5, q.committed), block('SAR 寄存器', String(q.code), q.n / 8, q.committed)] }; },
    };
  }
  if (id === 'architectures') {
    const r = architectureRows(p)[p.arch], stages = p.arch === 1 ? p.bits + 2 : p.arch === 2 ? Math.ceil(p.bits / 2) : 2, end = p.arch === 1 ? stages * 2 : stages + 6;
    const done = (t: number) => p.arch === 1 ? Math.floor(t / stages) - 1 : Math.floor(t) - stages;
    return { id, title: `${r.name}：区分单个样本延迟与连续吞吐`, kind: 'pipeline', axis: '时钟周期', unit: '拍', end,
      description: `fclk=${p.clock} MHz；同一颜色/编号始终表示同一个样本。`, scope: '复用本章 Flash 两拍、SAR N+2 拍、Pipeline 每级 2 位的教学时钟假设；不包含级内模拟建立或冗余校正。', stops: stops(Array.from({ length: end - 1 }, (_, i) => i + 1), end, x => x === 0 ? '样本 0 进入' : done(x) < 0 ? `第 ${x} 拍` : `样本 ${done(x)} 输出`),
      traces: [trace('已输出样本数', '个', Array.from({ length: end + 1 }, (_, i) => [{ x: i, y: Math.max(0, done(Math.max(0, i - 1)) + 1) }, { x: i, y: Math.max(0, done(i) + 1) }]).flat(), 1)],
      frame: t => { const tick = Math.floor(t), out = done(t), sar = p.arch === 1; return { headline: out < 0 ? '仍在转换 / 填充，尚无有效输出' : `样本 ${out} 输出有效`, detail: sar ? '一个比较器被逐次复用。本示意等 N+2 拍后才接收下一个样本。' : '每拍都能进入新样本，但每个样本仍要走完整条路径。充满后每拍输出，不等于零延迟。', values: [value('时钟时刻', t / p.clock, 'μs'), value('单样本延迟', r.latency, 'μs'), value('吞吐上限', r.capacity, 'kS/s'), { label: '最近输出样本', value: out < 0 ? '暂无' : String(out) }], blocks: sar ? [block('采样', `样本 ${Math.floor(tick / stages)}`, .5, tick % stages < 2), block('逐位复用比较器', `${Math.min(p.bits, Math.max(0, tick % stages - 1))}/${p.bits} 位`, (tick % stages) / stages, tick % stages >= 2), block('输出', out < 0 ? '等待' : `样本 ${out}`, out < 0 ? 0 : 1, out >= 0)] : Array.from({ length: stages }, (_, i) => block(p.arch === 0 ? i ? '编码寄存' : `并行 ${r.comparators} 比较器` : `第 ${i + 1} 级 · 2 位`, tick - i >= 0 && tick - i < end ? `样本 ${tick - i}` : '空', (tick - i >= 0 ? ((tick - i) % 4 + 1) / 4 : 0), tick >= i)) }; },
    };
  }
  if (id === 'delta') {
    const d = firstOrderDelta(p.amplitude, p.dc, p.osr), end = p.osr * 2;
    const held = (array: number[]) => array.slice(0, end).flatMap((y, x) => [{ x, y }, { x: x + 1, y }]);
    return { id, title: 'ΔΣ：积分、1 位量化、反馈与方框平均', kind: 'delta', axis: '调制时钟序号', unit: '拍', end,
      description: `播放两个 OSR=${p.osr} 的数据块，观察码密度如何形成平均值。`, scope: '复用本章丢弃 1024 点启动段的一阶真实循环；状态按时钟离散更新，不作模拟相内插值。方框平均是简易 sinc¹ 抽取。', stops: stops(Array.from({ length: end - 1 }, (_, i) => i + 1), end, x => x === 0 ? '观察段开始' : x % p.osr === 0 ? `数据块 ${x / p.osr} 就绪` : `第 ${x} 拍`),
      traces: [trace('输入', 'V', held(d.input)), trace('积分器状态', 'V', held(d.state), 2), trace('1 位输出', '±1', held(d.output), 1)], frame: t => { const n = Math.min(end - 1, Math.floor(t)), complete = Math.floor(t / p.osr), count = Math.floor(t) % p.osr; return { headline: complete ? `已完成 ${complete} 个平均块 · 当前样本 ${n}` : `正在累积第一块 · ${count}/${p.osr}`, detail: '递推顺序：s[n]=s[n−1]+x[n]−y[n−1]，再取 y[n]=sign(s[n])。上一拍输出回送积分器；累计满 OSR 拍后平均值才有效。', values: [value('x[n]', d.input[n], 'V'), value('s[n]', d.state[n], 'V'), value('y[n−1]', n ? d.output[n - 1] : d.initialFeedback, '', 0), { label: '最近有效平均值', value: complete ? fmt(d.decimated[complete - 1], 'V') : '尚未满一块' }], blocks: [block('求差 x−y[n−1]', fmt(d.input[n] - (n ? d.output[n - 1] : d.initialFeedback), 'V')), block('离散积分器', fmt(d.state[n], 'V'), Math.min(1, Math.abs(d.state[n]))), block('1 位量化 / z⁻¹', String(d.output[n]), d.output[n] > 0 ? 1 : 0), block(`OSR=${p.osr} 平均`, complete ? fmt(d.decimated[complete - 1], 'V') : `${count}/${p.osr}`, count / p.osr)] }; },
    };
  }
  if (id === 'sram') {
    const sim = simulateSramBehavior(p), rows = sramDisplayRows(sim.rows), end = rows.at(-1)![0];
    const series = [1, 2, 3, 4, 5].map(col => trace(['', 'Q', 'QB', 'BL', 'BLB', 'WL'][col], 'V', rows.map(r => ({ x: r[0], y: r[col] })), col - 1)), vs = (t: number, col: number) => motionSample(series[col - 1].points, t);
    return { id, title: `SRAM ${['保持', '读取', '写入'][p.mode]}：位线、字线与单元同步变化`, kind: 'sram', axis: '时间', unit: 'ns', end,
      description: '沿本章六管行为波形播放预充、访问和恢复；可在 WL 关断前后停住比较。', scope: '复用本章 1 ps RK4 六管行为积分并用显示副本插值；理想预充/写驱动。感测只检查差分门限，不代表实际感放输出。', stops: stops([.8, .9, 1, 1.02, 1.04 + p.pulse], end, x => x === 0 ? '预充' : x === .8 ? '预充关闭' : x === .9 ? '写数据准备' : x === 1 ? 'WL 上升' : x === 1.02 ? '访问窗口' : x === end ? '检查保持' : 'WL 关断'), traces: series,
      frame: t => { const q = vs(t, 1), qb = vs(t, 2), bl = vs(t, 3), blb = vs(t, 4), wl = vs(t, 5), pre = t < .8, ready = p.mode === 1 && (p.initial ? 1 : -1) * (bl - blb) * 1000 >= p.sense; return { phase: pre ? 1 : wl > p.vdd / 2 ? 2 : 0, headline: pre ? '预充并均衡两根位线' : wl > p.vdd / 2 ? p.mode === 2 ? '写驱动通过访问管改变存储节点' : '访问管导通，读差分逐渐形成' : p.mode === 0 ? 'WL 关闭，交叉反馈保持数据' : 'WL 关闭，检查存储节点恢复', detail: p.mode === 2 ? t < end ? `目标 Q=${p.data}。先观察节点翻转，再在 WL 关闭后检查保持；当前时刻尚不能宣告最终写入结果。` : `目标 Q=${p.data}。最终${sim.measurement.writeSucceeded ? '写入成功' : '写入未成功'}，应观察字线关闭后的保持结果。` : p.mode === 1 ? ready ? '有符号差分已到门限；真实感放还需要单独的 SAE 时序与 MOS 验证。' : '差分尚未达到指定门限，不能提前宣布数据有效。' : '单元与位线隔离，保持过程不执行读写。', values: [value('Q', q, 'V'), value('QB', qb, 'V'), value('BL−BLB', (bl - blb) * 1000, 'mV'), { label: '感测门限状态', value: p.mode !== 1 ? '本操作不感测' : ready ? '已到门限' : '未到门限' }], blocks: [block('BL', fmt(bl, 'V'), bl / p.vdd, pre || wl > 0), block('Q', fmt(q, 'V'), q / p.vdd), block('QB', fmt(qb, 'V'), qb / p.vdd), block('BLB', fmt(blb, 'V'), blb / p.vdd, pre || wl > 0), block('WL', fmt(wl, 'V'), wl / p.vdd, wl > 0)] }; },
    };
  }
  if (variant === 'controller') {
    // The controller demo uses its own Vin control; gate parameters do not change this ideal FSM.
    const vin = p.motionVin ?? .63, rows = sarControlTrace(vin), end = rows.length;
    const get = (t: number) => t >= end ? { ...rows.at(-1)!, state: 'IDLE', we: 0, done: 0, explanation: '写使能已撤销；本次转换的数据传输完成。' } : rows[Math.floor(t)];
    return { id: 'digital-controller', title: '转换结果怎样经过寄存器写入缓存', kind: 'controller', axis: '控制时钟', unit: '拍', end,
      description: `独立控制演示 Vin=${fmt(vin, 'V')}；SETTLE 与 COMPARE 分拍，WE 只在 STORE 有效。`, scope: '复用本章理想 8 位 SAR 状态机，ready=1；只演示数据/控制时序，不执行真实 SRAM 写入，也不含 CDC。', stops: stops(Array.from({ length: end - 1 }, (_, i) => i + 1), end, x => x === end ? '写使能撤销' : `${x} · ${rows[x].state}${rows[x].bit === null ? '' : ' b' + rows[x].bit}`),
      traces: (['sample', 'done', 'we'] as const).map((key, i) => trace(key.toUpperCase(), '0/1', rows.flatMap((r, j) => [{ x: j, y: r[key] }, { x: j + 1, y: r[key] }]).concat([{ x: end, y: 0 }]), i)),
      frame: t => { const q = get(t); return { headline: `${q.state}${q.bit === null ? '' : ' · b' + q.bit}`, detail: q.explanation, values: [{ label: '试探寄存器', value: q.trial.toString(2).padStart(8, '0') }, { label: '结果寄存器', value: q.code.toString(2).padStart(8, '0') }, value('DONE', q.done, '', 0), value('WE', q.we, '', 0)], bits: q.code.toString(2).padStart(8, '0').split(''), blocks: [block('采样保持', fmt(vin, 'V'), vin, q.sample === 1), block('SAR 控制', q.state, .5, q.state === 'SETTLE' || q.state === 'COMPARE'), block('结果寄存器', String(q.code), q.done, q.done === 1), block('SRAM 写接口', q.we ? 'WE=1 · 写入' : 'WE=0', q.we, q.we === 1)] }; },
    };
  }
  const m = digitalModel(p), initial = logicValue(p.gate, p.a, p.b), toggled = logicValue(p.gate, 1 - p.a, p.b), tau = initial === toggled ? m.tauRise : toggled ? m.tauRise : m.tauFall;
  const at4 = toggled + (initial - toggled) * Math.exp(-3 / tau), returnTau = initial ? m.tauRise : m.tauFall, end = Math.max(6, 4 + 6 * returnTau);
  const input = (t: number) => t >= 1 && t < 4 ? 1 - p.a : p.a;
  const output = (t: number) => (t < 1 ? initial : t < 4 ? toggled + (initial - toggled) * Math.exp(-(t - 1) / tau) : initial + (at4 - initial) * Math.exp(-(t - 4) / returnTau)) * p.vdd;
  return { id: 'digital-gate', title: '逻辑跳变怎样通过电阻给负载充放电', kind: 'gate', axis: '时间', unit: 'ns', end,
    description: `${gateNames[p.gate]}：A 从当前 ${p.a} 在 1 ns 翻转，4 ns 恢复；B 保持 ${p.b}。`, scope: '本章固定等效电阻 RC 模型、理想输入阶跃；SPICE 输入边沿参数不作用于此演示。阻断输入下输出可以完全不翻转。', stops: stops([1, 1 + Math.LN2 * tau, 4, 4 + Math.LN2 * returnTau], end, x => x === 0 ? '初始逻辑' : x === 1 ? 'A 翻转' : x === 4 ? 'A 恢复' : x === end ? '观察结束' : 'RC 半幅时刻'),
    traces: [trace('A', 'V', [{ x: 0, y: p.a * p.vdd }, { x: 1, y: p.a * p.vdd }, { x: 1, y: (1 - p.a) * p.vdd }, { x: 4, y: (1 - p.a) * p.vdd }, { x: 4, y: p.a * p.vdd }, { x: end, y: p.a * p.vdd }]), trace('Y', 'V', seq(end, output), 1)],
    frame: t => ({ headline: initial === toggled ? 'B 阻断了这次 A 跳变，输出逻辑不变' : t < 1 ? '输入尚未翻转' : t < 4 ? '负载向新逻辑电平建立' : '输入恢复，负载重新建立', detail: '布尔关系确定目标电平；负载 RC 决定到达该电平的速度。50% 延迟与完整建立时间是不同指标。', values: [value('A', input(t), '', 0), value('B', p.b, '', 0), value('Y', output(t), 'V'), { label: '目标逻辑 Y', value: String(logicValue(p.gate, input(t), p.b)) }], blocks: [block('A / B', `${input(t)} / ${p.b}`, input(t)), block(gateNames[p.gate], `目标 ${logicValue(p.gate, input(t), p.b)}`, .5), block(`CL=${p.load} fF`, fmt(output(t), 'V'), output(t) / p.vdd)] }),
  };
}

export function buildCmfbMotion(c: CmfbConfig): MotionDemo {
  const rows = cmfbBehavior(c), p = cmfbParameters(c), end = 32, dead = c.deadPct / 200;
  const phase = (t: number) => { const x = t % 1; return t === end || x < dead || (x >= .5 - dead && x < .5 + dead) || x >= 1 - dead ? 0 : x < .5 ? 1 : 2; };
  return { id: 'cmfb', title: 'SC-CMFB：两相感测与逐拍共模修正', kind: 'cmfb', axis: '时钟周期进度', unit: '拍', end,
    description: `每拍 ${fmt(1000 / c.fsKHz, 'μs')}，按当前死区切换 φ1 / φ2；每拍末统一刷新行为状态。`, scope: '使用本专题充分建立的逐拍模型。相位窗口按实际设置显示，但电压只在整拍更新，不代表有限 Ron 的相内波形；需用下方 SPICE 验证相内建立。',
    stops: stops(Array.from({ length: 32 }, (_, i) => [i + dead, i + .5 + dead, i + 1]).flat(), end, x => x === 0 ? '初态 / 死区' : x === end ? '32 拍末' : Number.isInteger(x) ? `第 ${x} 拍更新` : `${Math.floor(x) + 1} · φ${x % 1 < .5 ? 1 : 2}`),
    traces: [trace('Vcm', 'V', rows.slice(0, -1).flatMap(r => [{ x: r.cycle, y: r.vcm }, { x: r.cycle + 1, y: r.vcm }]).concat([{ x: end, y: rows.at(-1)!.vcm }])), trace('Vfb', 'V', rows.slice(0, -1).flatMap(r => [{ x: r.cycle, y: r.fb }, { x: r.cycle + 1, y: r.fb }]).concat([{ x: end, y: rows.at(-1)!.fb }]), 1)],
    frame: t => { const r = rows[Math.floor(t)], ph = phase(t); return { phase: ph, headline: ph === 1 ? 'φ1：Cs± 接参考预充，Ch 保持偏置' : ph === 2 ? 'φ2：Cs± 接输出，感测平均值' : '死区 / 拍末：断开开关，逐拍状态刷新', detail: r.clipped ? '共模对象已触及余量限幅；波形有界不能证明环路稳定。' : `刷新比例 α=${p.alpha.toFixed(3)}，局部极点最大模=${p.radius.toFixed(3)}。匹配 Cs 抵消差模，失配会把差模耦合到共模。`, values: [value('Vcm', r.vcm, 'V'), value('Vfb', r.fb, 'V'), value('共模误差', r.e * 1000, 'mV'), value('Vfb−Vbias', (r.fb - cmfbBias) * 1000, 'mV')], blocks: [block('Cs+ 感测', ph === 1 ? fmt(c.cmrefV, 'V') : fmt(r.vp, 'V'), .5, ph !== 0), block('Cs− 感测', ph === 1 ? fmt(c.cmrefV, 'V') : fmt(r.vn, 'V'), .5, ph !== 0), block('Ch / 共模偏置', fmt(r.fb, 'V'), Math.max(0, Math.min(1, r.fb / 1.8)), ph === 2), block('共模对象', fmt(r.vcm, 'V'), r.vcm / 1.8)] }; },
  };
}
