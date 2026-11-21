import { foldedControls, foldedDefaults } from './foldedSchema.ts';
export type BaseLessonId = 'mos' | 'opamp' | 'sar';
export type ExtraLessonId = 'intro' | 'device' | 'bias' | 'folded' | 'noise' | 'sampling' | 'comparator' | 'dac' | 'architectures' | 'delta';
export type LessonId = BaseLessonId | ExtraLessonId | 'sram' | 'digital';
export const lessonIds: LessonId[] = ['intro', 'device', 'mos', 'bias', 'folded', 'opamp', 'noise', 'sampling', 'comparator', 'dac', 'sar', 'architectures', 'delta', 'sram', 'digital'];
export const isExtraLesson = (id: LessonId): id is ExtraLessonId => !['mos', 'opamp', 'sar', 'sram', 'digital'].includes(id);
export type ControlSpec = { key: string; label: string; symbol: string; min: number; max: number; step: number; unit: string; digits: number; group?: string };
const c = (key: string, label: string, symbol: string, min: number, max: number, step: number, unit: string, digits = 1, group?: string): ControlSpec => ({ key, label, symbol, min, max, step, unit, digits, group });
export const extraControls: Record<ExtraLessonId, ControlSpec[]> = {
  folded: foldedControls,
  intro: [c('r', '串联电阻', 'R', .1, 30, .1, 'kΩ'), c('c', '滤波电容', 'C', 10, 2000, 10, 'pF', 0), c('fin', '输入频率', 'fin', 1, 1000, 1, 'kHz', 0), c('measure', '观测时刻', 'tm', .1, 100, .1, 'μs'), c('amplitude', '阶跃幅度', 'A', .1, 1, .1, 'V')],
  device: [c('vgs', '栅源电压', 'VGS', .2, 1.2, .01, 'V', 2), c('vds', '漏源电压', 'VDS', .05, 1.8, .01, 'V', 2), c('width', '晶体管宽度', 'W', 2, 60, 1, 'μm', 0), c('lambda', '沟道长度调制', 'λ', 0, .1, .005, 'V⁻¹', 3)],
  bias: [c('tail', '尾电流', 'Itail', 10, 200, 5, 'μA', 0), c('ov', '平衡过驱动', 'Vov', .1, .4, .01, 'V', 2), c('vdiff', '差分输入', 'Vd', -100, 100, 1, 'mV', 0), c('mismatch', '镜像比例误差', 'δ', -10, 10, .1, '%'), c('vcm', '输入共模', 'VCM', .5, 1.5, .01, 'V', 2)],
  noise: [c('en', '白噪声密度', 'en', 2, 50, 1, 'nV/√Hz', 0), c('corner', '闪烁噪声拐点', 'fc', 0, 10000, 100, 'Hz', 0), c('bw', '积分上限', 'B', 1, 500, 1, 'kHz', 0), c('gain', '电压增益', 'G', 1, 20, 1, 'V/V', 0), c('amplitude', '输入正弦幅度', 'A', 1, 100, 1, 'mV', 0), c('cubic', '三阶系数', 'a₃', 0, 100, .1, 'V⁻²')],
  sampling: [c('fs', '采样速率', 'fs', 10, 1000, 10, 'kS/s', 0), c('fin', '输入频率', 'fin', 1, 900, 1, 'kHz', 0), c('ron', '总采样电阻', 'R', .1, 20, .1, 'kΩ'), c('cap', '采样电容', 'Cs', 1, 1000, 1, 'pF', 0), c('duty', '采集占空比', 'D', 5, 90, 5, '%', 0), c('bits', '目标分辨率', 'N', 8, 14, 1, 'bit', 0)],
  comparator: [c('vdiff', '真实差分输入', 'ΔVin', -5, 5, .1, 'mV'), c('offset', '输入参考失调', 'Vos', -5, 5, .1, 'mV'), c('tau', '再生时间常数', 'τ', .1, 5, .1, 'ns'), c('deadline', '判决时限', 'td', 1, 40, 1, 'ns', 0), c('cref', '参考储能电容', 'Cref', 10, 1000, 10, 'pF', 0), c('rref', '参考源输出电阻', 'Rref', 10, 5000, 10, 'Ω', 0), c('charge', '参考抽取电荷', 'ΔQ', 0, 100, 1, 'fC', 0)],
  dac: [c('code', '输入码', 'D', 0, 255, 1, '', 0), c('mismatch', '电容组相对失配', 'σ', 0, 2, .1, '%'), c('trim', 'MSB 权重修调', 'trim', -2, 2, .01, '%', 2), c('seed', '失配样本种子', 'seed', 1, 99, 1, '', 0)],
  architectures: [c('bits', '目标分辨率', 'N', 4, 16, 1, 'bit', 0), c('rate', '目标采样速率', 'fs', 10, 2000, 10, 'kS/s', 0), c('clock', '可用时钟', 'fclk', 1, 1000, 1, 'MHz', 0), c('budget', '比较器数量上限', 'M', 1, 10000, 1, '', 0), c('latency', '延迟上限', 'tmax', .1, 100, .1, 'μs')],
  delta: [c('osr', '过采样比', 'OSR', 8, 128, 8, '', 0, 'ΔΣ 调制器'), c('amplitude', '输入正弦幅度', 'A', .1, .9, .05, 'V', 2, 'ΔΣ 调制器'), c('dc', '输入直流分量', 'DC', -.5, .5, .05, 'V', 2, 'ΔΣ 调制器'), c('cap', '采样电容', 'Cs', 1, 100, 1, 'pF', 0, '12 位采集链'), c('source', '源与开关总电阻', 'R', .1, 20, .1, 'kΩ', 1, '12 位采集链'), c('acq', '采集时间', 'tacq', .05, 10, .05, 'μs', 2, '12 位采集链'), c('frontnoise', '前端输入噪声', 'σFE', 1, 500, 1, 'μV rms', 0, '12 位采集链')],
};
export const extraDefaults: Record<ExtraLessonId, Record<string, number>> = {
  folded: foldedDefaults,
  intro: { r: 10, c: 100, fin: 50, measure: 1, amplitude: 1 }, device: { vgs: .8, vds: .9, width: 20, lambda: .04 },
  bias: { tail: 50, ov: .2, vdiff: 0, mismatch: 3, vcm: 1 }, noise: { en: 15, corner: 100, bw: 100, gain: 5, amplitude: 30, cubic: 20 },
  sampling: { fs: 100, fin: 70, ron: 10, cap: 100, duty: 40, bits: 12 }, comparator: { vdiff: .2, offset: -.5, tau: 2, deadline: 5, cref: 100, rref: 1000, charge: 50 },
  dac: { code: 127, mismatch: .5, trim: 0, seed: 7 }, architectures: { bits: 12, rate: 100, clock: 10, budget: 64, latency: 5, arch: 0 },
  delta: { osr: 16, amplitude: .5, dc: 0, cap: 10, source: 10, acq: .5, frontnoise: 250 },
};
export const extraRanges = Object.fromEntries(Object.entries(extraControls).map(([id, controls]) => [id, Object.fromEntries(controls.map(c => [c.key, [c.min, c.max]]))])) as Record<ExtraLessonId, Record<string, [number, number]>>;
extraRanges.architectures.arch = [0, 2];
export const integerParams: Partial<Record<LessonId, string[]>> = { sampling: ['bits'], dac: ['code', 'seed'], architectures: ['arch', 'bits', 'budget'], delta: ['osr'], sram: ['mode', 'initial', 'data'], digital:['gate','a','b'] };
