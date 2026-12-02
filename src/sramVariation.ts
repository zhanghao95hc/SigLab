import { validateSimulationProvenance, type SimulationProvenance } from './simulationProvenance.ts';
import { gaussian, rng, validateParams } from './models.ts';
import type { Params } from './models.ts';

export const sramCorners = ['TT', 'FF', 'SS', 'FS', 'SF'] as const;
export const sramTransistors = ['MPQ', 'MNQ', 'MPB', 'MNB', 'MAL', 'MAR'] as const;
export type SramCorner = typeof sramCorners[number];
type SramTransistor = typeof sramTransistors[number];
type DeviceShift = { vtMv: number; betaScale: number };
export type VariationCase = { name: string; corner: SramCorner; vdd: number; tempC: number; shifts: Record<SramTransistor, DeviceShift> };
export type VariationConfig = { mode: 'pvt' | 'mc'; corner: SramCorner; tempC: number; count: number; seed: number; sigmaVt: number; sigmaBeta: number };
export const variationDefaults: VariationConfig = { mode: 'pvt', corner: 'TT', tempC: 27, count: 24, seed: 7, sigmaVt: 35, sigmaBeta: 8 };

export function validateVariation(raw: unknown): VariationConfig {
  if (!raw || typeof raw !== 'object') throw Error('请选择 SRAM 变异实验配置');
  const c = raw as VariationConfig;
  if (!['pvt', 'mc'].includes(c.mode) || !sramCorners.includes(c.corner)) throw Error('SRAM 实验模式或工艺角无效');
  function number(value: number, low: number, high: number, integer = false) {
    if (!Number.isFinite(value) || value < low || value > high || (integer && !Number.isInteger(value))) throw Error('SRAM 变异实验参数超出范围');
    return value;
  }
  return { mode: c.mode, corner: c.corner, tempC: number(c.tempC, -40, 125), count: number(c.count, 8, 64, true),
    seed: number(c.seed, 1, 2147483647, true), sigmaVt: number(c.sigmaVt, 0, 90), sigmaBeta: number(c.sigmaBeta, 0, 25) };
}

export function planSramVariation(params: Params, config: VariationConfig): VariationCase[] {
  const random = rng(config.seed);
  const make = (name: string, corner: SramCorner, vdd: number, tempC: number, mismatch = false): VariationCase => {
    const shifts = {} as VariationCase['shifts'];
    for (const id of sramTransistors) {
      const width = id.startsWith('MP') ? params.pu : id.startsWith('MN') ? params.pd : params.pg;
      const logSigma = Math.sqrt(Math.log1p((config.sigmaBeta / (100 * Math.sqrt(width))) ** 2));
      shifts[id] = mismatch ? {
        vtMv: config.sigmaVt * gaussian(random) / Math.sqrt(width),
        betaScale: Math.exp(logSigma * gaussian(random) - logSigma ** 2 / 2),
      } : { vtMv: 0, betaScale: 1 };
    }
    return { name, corner, vdd, tempC, shifts };
  };
  if (config.mode === 'mc') return [
    make('无失配基线', config.corner, params.vdd, config.tempC),
    ...Array.from({ length: config.count }, (_, i) => make(`MC ${i + 1}`, config.corner, params.vdd, config.tempC, true)),
  ];
  const baseline = make('标称基线', 'TT', params.vdd, 27);
  const corners = sramCorners.flatMap(corner => [.9, 1, 1.1].flatMap(scale => [-40, 27, 125].flatMap(tempC =>
    corner === 'TT' && scale === 1 && tempC === 27 ? [] : [make(`${corner} · ${Math.round(scale * 100)}% · ${tempC}°C`, corner, params.vdd * scale, tempC)])));
  return [baseline, ...corners];
}

export type VariationMetrics = {
  holdSnmMv: number; readSnmMv: number; writeTripMv: number | null;
  readNs: number | null; writeNs: number | null; disturbMv: number;
  leakageNa: number | null; readPassed: boolean; writePassed: boolean; holdPassed: boolean;
};
export type VariationRow = VariationCase & { metrics: VariationMetrics | null; error?: string };
export type VariationTrace = {
  vtc: number[][]; writeSweep: number[][]; transient: number[][];
  netlist: string; log: string;
};
export type VariationResult = { provenance?:SimulationProvenance; config: VariationConfig; params: Params; rows: VariationRow[]; trace?: VariationTrace; engine: 'ngspice'; planned?: number; cancelled?: boolean };
export type VariationSnapshot = {
  provenance?: SimulationProvenance;
  batch: Omit<VariationResult, 'trace'>;
  detail: { index: number; trace: VariationTrace } | null;
  buildId: string;
};

export const variationMetrics = [
  { key: 'holdSnmMv', label: '保持 SNM', unit: 'mV', worst: 'min', method: 'WL 关闭。分别扫左右两半的反相器 VTC，取蝴蝶图较小叶瓣的最大内接正方形。' },
  { key: 'readSnmMv', label: '读 SNM', unit: 'mV', worst: 'min', method: 'WL、BL、BLB 固定在 VDD 后重扫。访问管抬高低存储节点，常使读裕量变小。' },
  { key: 'writeTripMv', label: '静态写翻转位线', unit: 'mV', worst: 'min', method: 'WL 有效，高侧位线固定在 VDD，写低侧从 VDD 准静态下扫。以 Q 和 QB 交叉时的低侧位线电压定义写能力，越高越容易写。取两方向中较低的值。' },
  { key: 'readNs', label: '读门限延迟', unit: 'ns', worst: 'max', method: '从 WL 上升 50% 算起，测正确极性的 BL 差分到达门限。两方向都需达标且读后保持。' },
  { key: 'writeNs', label: '动态写延迟', unit: 'ns', worst: 'max', method: '从 WL 上升 50% 到两个存储节点均越过 VDD/2。关闭 WL 后再检查写入值，两方向都成功才汇报最慢值。' },
  { key: 'disturbMv', label: '读扰动峰值', unit: 'mV', worst: 'max', method: '读窗口内记录原低节点的最高电压，取两个存储方向中更大的峰值。' },
  { key: 'leakageNa', label: '待机漏电', unit: 'nA', worst: 'max', method: 'WL=0，两条位线保持预充高。保持夹具从有效初值开始，取瞬态末段的供电电流，报告两个存储方向中的较大值。' },
] as const satisfies ReadonlyArray<{ key: keyof VariationMetrics; label: string; unit: string; worst: 'min' | 'max'; method: string }>;

export function validateVariationSnapshot(raw: unknown): VariationSnapshot {
  const invalid = () => { throw Error('SRAM 批次存档格式无效'); };
  const r = raw as VariationSnapshot;
  if (!r || !r.batch || r.batch.engine !== 'ngspice' || typeof r.buildId !== 'string' || !/^[a-f0-9]{24}$/.test(r.buildId)) return invalid();
  const config = validateVariation(r.batch.config);
  const params = validateParams('sram', r.batch.params);
  const plan = planSramVariation(params, config);
  const { rows, planned, cancelled } = r.batch;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > plan.length || (planned !== undefined && planned !== plan.length)
    || (cancelled !== undefined && typeof cancelled !== 'boolean') || (!cancelled && rows.length !== plan.length)) return invalid();
  for (const [i, row] of rows.entries()) {
    if (!row || row.name !== plan[i].name || row.corner !== plan[i].corner || row.vdd !== plan[i].vdd || row.tempC !== plan[i].tempC) return invalid();
    if (!sramTransistors.every(id => row.shifts?.[id] && Number.isFinite(row.shifts[id].vtMv) && Number.isFinite(row.shifts[id].betaScale) && row.shifts[id].betaScale > 0)) return invalid();
    if (row.metrics === null) {
      if (typeof row.error !== 'string' || row.error.length > 2000) return invalid();
    } else if (!row.metrics || row.error !== undefined ||
      !variationMetrics.every(m => (row.metrics![m.key] === null && ['writeTripMv','readNs','writeNs','leakageNa'].includes(m.key))
        || (Number.isFinite(row.metrics![m.key]) && row.metrics![m.key]! >= 0)) ||
      !(['holdPassed','readPassed','writePassed'] as const).every(k => typeof row.metrics![k] === 'boolean')) return invalid();
  }
  if (r.detail !== null) {
    const trace = r.detail?.trace;
    if (!trace || !Number.isInteger(r.detail.index) || !rows[r.detail.index]?.metrics ||
      typeof trace.log !== 'string' || trace.log.length > 2100000 || typeof trace.netlist !== 'string' || trace.netlist.length > 250000) return invalid();
    const validTable = (table: number[][], columns: number, max: number) => Array.isArray(table) && table.length > 1 && table.length <= max &&
      table.every(row => Array.isArray(row) && row.length === columns && row.every(Number.isFinite));
    if (!validTable(trace.vtc,5,400) || !validTable(trace.writeSweep,5,400) || !validTable(trace.transient,19,1200)) return invalid();
  }
  const provenance=r.provenance===undefined?r.batch.provenance:r.provenance;
  return { ...(provenance===undefined?{}:{provenance:validateSimulationProvenance(provenance)}),batch: { ...(r.batch.provenance===undefined?{}:{provenance:validateSimulationProvenance(r.batch.provenance)}),config, params, rows, engine:'ngspice', planned, cancelled }, detail: r.detail, buildId:r.buildId };
}

export const sramVariationReferences = [
  { title: 'Read Stability and Write-Ability Analysis of SRAM Cells for Nanometer Technologies', author: 'Grossar / Stucchi / Maex / Dehaene', chapter: '读稳定性、静态写能力与失配', url: 'https://doi.org/10.1109/JSSC.2006.883344' },
  { title: 'Matching Properties of MOS Transistors', author: 'Pelgrom / Duinmaijer / Welbers', chapter: '面积与局部阈值、电流因子失配', url: 'https://docenti.ing.unipi.it/~a008309/mat_stud/PSM/Archive/2017/Optional_Material/Pelgrom_JSSC_1989_Original_paper_on_Matching.pdf' },
];
