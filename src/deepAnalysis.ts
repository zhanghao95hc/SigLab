import { deepLessons } from './deepContent.ts';
import { integerParams, isExtraLesson } from './courseSchema.ts';
import type { LessonId } from './courseSchema.ts';
import { extraModel } from './extraModels.ts';
import { mosModel, opampModel, ranges, sarModel, validateParams } from './models.ts';
import type { Params } from './models.ts';
import { sramModel } from './sram.ts';
import { digitalModel } from './digital.ts';
export type ScanMetric = { label: string; unit: string };
export const scanMetrics: Record<LessonId, ScanMetric[]> = Object.fromEntries(Object.entries({
  intro: [['带宽', 'kHz'], ['输入频点增益', 'dB'], ['观测残差', '%']],
  device: [['gm/ID', 'V⁻¹'], ['本征增益', 'V/V'], ['饱和余量', 'V']],
  mos: [['增益绝对值', 'V/V'], ['单极点带宽', 'MHz'], ['饱和余量', 'V']],
  bias: [['差分跨导', 'mS'], ['输入平衡修正', 'mV'], ['尾管余量', 'V']],
  folded: [['折叠电流', 'μA'], ['共模相位裕度', '°'], ['共模静态误差', 'mV']],
  opamp: [['相位裕度', '°'], ['单位增益频率', 'MHz'], ['2% 建立时间', 'μs']],
  noise: [['输入噪声', 'μV rms'], ['THD', 'dB'], ['SNDR', 'dB']],
  sampling: [['混叠频率', 'kHz'], ['满幅建立误差', 'LSB'], ['kT/C 噪声', 'μV rms']],
  comparator: [['再生延迟', 'ns'], ['有效输入', 'mV'], ['判决时参考残余', 'mV']],
  dac: [['最大绝对 DNL', 'LSB'], ['最大绝对 INL', 'LSB'], ['非正步长数', '']],
  sar: [['动态 SNDR', 'dB'], ['动态 ENOB', 'bit'], ['静态输出码', '']],
  architectures: [['比较器数量', ''], ['延迟', 'μs'], ['吞吐能力', 'kS/s']],
  delta: [['ΔΣ 带内 SNDR', 'dB'], ['采集链满幅建立误差', 'LSB'], ['采集链噪声预算 ENOB', 'bit']],
  sram: [['读低节点峰值', 'V'], ['读门限到达时间', 'ns'], ['反向写入翻转时间', 'ns']],
  digital:[['阶跃最坏门延迟','ns'],['CL 动态功耗','μW'],['hold 裕量','ns']],
}).map(([id, metrics]) => [id, metrics.map(([label, unit]) => ({ label, unit }))])) as Record<LessonId, ScanMetric[]>;

export type DesignScan = { version: 1; lesson: LessonId; axis: string; low: number; high: number; params: Params; scope: string; at: string; rows: { x: number; params: Params; metrics: (number | null)[]; diagnostic: string }[] };
export function scanValues(id: LessonId, p: Params): { metrics: (number | null)[]; diagnostic: string } {
  let values: (number | null)[], diagnostic = '';
  if (isExtraLesson(id)) {
    const m = extraModel(id, p), v = m.values;
    diagnostic = m.warnings.join('；') || (m.checks.every(c => c.pass) ? '本课挑战指标通过' : '部分本课挑战指标未通过');
    switch (id) {
      case 'intro': values = [v.fc, 20 * Math.log10(v.gain), v.residual * 100]; break;
      case 'device': values = [v.current > 0 ? v.efficiency : null, v.gds > 0 ? v.gm / v.gds : null, v.current > 0 ? p.vds - v.ov : null]; break;
      case 'bias': values = [v.gm * 1e3, v.offset * 1e3, v.headroom]; break;
      case 'folded': values = [v.fold, v.pm, v.residual * 1e3]; break;
      case 'noise': values = [v.inputRms * 1e6, v.thd, v.sndr]; break;
      case 'sampling': values = [v.alias, v.errorLsb, v.noise * 1e6]; break;
      case 'comparator': values = [v.delay, v.effective * 1e3, v.droop]; break;
      case 'dac': values = [v.maxDnl, v.maxInl, v.nonPositive]; break;
      case 'architectures': values = [v.comparators, v.latency, v.capacity]; break;
      case 'delta': values = [v.dsSndr, v.errorLsb, v.enob]; break;
    }
  } else if (id === 'digital') {
    const m=digitalModel(p); values=[Math.max(m.phl,m.plh),m.powerUw,m.hold]; diagnostic=`setup ${m.setup.toFixed(3)} ns；hold ${m.hold.toFixed(3)} ns`;
  } else if (id === 'sram') {
    const m = sramModel(p); values = [m.read.measurement.lowRise, m.read.measurement.readDelay, m.write.measurement.writeDelay];
    diagnostic = `读后${m.read.measurement.retained ? '保持' : '数据丢失'}；写入${m.write.measurement.writeSucceeded ? '成功' : '失败'}${p.initial === p.data ? '（未反向写入）' : ''}`;
  } else if (id === 'mos') {
    const m = mosModel(p); values = [Math.abs(m.gain), m.bandwidth / 1e6, m.id > 0 ? m.vd - m.ov : null]; diagnostic = m.region;
  } else if (id === 'opamp') {
    const m = opampModel(p); values = [m.pm, m.unity / 1e6, m.settling]; diagnostic = m.stable ? '宏模型闭环稳定；仍须 MOS 验证' : '宏模型闭环不稳定';
  } else {
    const m = sarModel(p); values = [m.sndr, m.enob, m.code]; diagnostic = '固定种子行为测试；不含动态建立';
  }
  return { metrics: values.map(v => v !== null && Number.isFinite(v) ? v : null), diagnostic };
}
export function runDesignScan(id: LessonId, input: Params, axis: string, low: number, high: number): DesignScan {
  const params = validateParams(id, input), allowed = deepLessons[id].axes.some(a => a[0] === axis), bounds = ranges[id][axis];
  if (!allowed || !bounds || !Number.isFinite(low) || !Number.isFinite(high) || low < bounds[0] || high > bounds[1] || low >= high) throw new Error('扫描范围须在本课允许范围内，且起点小于终点。');
  const integer = (integerParams[id] || []).includes(axis);
  if (integer && (!Number.isInteger(low) || !Number.isInteger(high))) throw new Error('离散扫描轴的端点必须为整数。');
  const xs = [...new Set(Array.from({ length: 7 }, (_, i) => { const x = low + (high - low) * i / 6; return integer ? Math.round(x) : Number(x.toPrecision(10)); }))];
  const rows = xs.map(x => { const p = validateParams(id, { ...params, [axis]: x }); return { x, params: p, ...scanValues(id, p) }; });
  return { version: 1, lesson: id, axis, low, high, params, scope: deepLessons[id].scope, at: new Date().toISOString(), rows };
}
export function scanCsv(scan: DesignScan) {
  const quote = (x: unknown) => '"' + String(x ?? '未定义/未确认').replaceAll('"', '""') + '"';
  const meta = scanMetrics[scan.lesson];
  const axis = deepLessons[scan.lesson].axes.find(a => a[0] === scan.axis)!;
  return [['model', scan.scope], ['at', scan.at], ['fixed_params', JSON.stringify(scan.params)], [axis[0] + (axis[2] ? ' / ' + axis[2] : ''), ...meta.map(m => m.label + (m.unit ? ' / ' + m.unit : '')), '诊断'], ...scan.rows.map(r => [r.x, ...r.metrics, r.diagnostic])].map(r => r.map(quote).join(',')).join('\n');
}
