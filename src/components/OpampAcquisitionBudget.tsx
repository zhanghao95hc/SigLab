import { useSessionState } from '../useSessionState';
import { defaultMosNumerics, numericsText } from '../mosNumerics';
import { defaultMosStimulus, stimulusText } from '../mosStimulus';
import { useState } from 'react';
import type { SpiceResult } from '../spiceTypes';
import { acquisitionNoise, summarizeMos, validateMosCheckpoint } from '../opampWorkbench';
import type { AdcConfig, MosCheckpoint } from '../opampWorkbench';
import { compensationName } from '../opamp';
import { download, readStored, writeStored } from '../storage';
type BudgetInputs = { samplePf: number; frontUv: number; comparatorUv: number; referenceUv: number };
type Bridge = { config: MosCheckpoint; inputs: BudgetInputs; at: string; dynamicLsb: number | null; totalLsb: number | null };
function validateBridge(raw: unknown): Bridge | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') throw new Error('预算快照无效');
  const v = raw as Bridge, config = validateMosCheckpoint(v.config);
  if (typeof v.at !== 'string' || !Number.isFinite(Date.parse(v.at)) || !v.inputs || [v.dynamicLsb, v.totalLsb].some(n => n !== null && (typeof n !== 'number' || !Number.isFinite(n) || n < 0))) throw new Error('预算快照无效');
  acquisitionNoise(config.adc.bits, config.adc.fullScaleV, v.inputs.samplePf, v.inputs.frontUv, v.inputs.comparatorUv, v.inputs.referenceUv);
  if (v.inputs.samplePf > config.params.cl) throw new Error('采样电容不能大于总负载');
  return { config, inputs: v.inputs, at: v.at, dynamicLsb: v.dynamicLsb, totalLsb: v.totalLsb };
}
function BudgetTable({ adc, inputs, dynamicLsb, totalLsb }: { adc: AdcConfig; inputs: BudgetInputs; dynamicLsb: number | null; totalLsb: number | null }) {
  const n = acquisitionNoise(adc.bits, adc.fullScaleV, inputs.samplePf, inputs.frontUv, inputs.comparatorUv, inputs.referenceUv), lsb = adc.fullScaleV / 2 ** adc.bits;
  const rows = [['前端附加噪声', inputs.frontUv], ['采样 kT/C · 300 K', n.thermalV * 1e6], ['比较器输入噪声', inputs.comparatorUv], ['参考等效输入噪声', inputs.referenceUv], ['模拟随机噪声 RSS', n.analogRmsV * 1e6], ['理想量化噪声', n.quantRmsV * 1e6]] as const;
  const bound = totalLsb === null ? null : totalLsb + 3 * n.analogRmsV / lsb;
  return <><div className="table-scroll"><table aria-label="MOS 关联采集链预算"><thead><tr><th>独立随机来源</th><th>RMS / μV</th><th>RMS / LSB</th></tr></thead><tbody>{rows.map(([label, v]) => <tr key={label}><td>{label}</td><td>{v.toFixed(3)}</td><td>{(v * 1e-6 / lsb).toFixed(4)}</td></tr>)}</tbody></table></div>
    <div className="budget-verdict"><p>采集末动态残差上界：<strong>{dynamicLsb === null ? '未确认' : dynamicLsb.toFixed(4) + ' LSB'}</strong>；含静态偏差的总残差上界：<strong>{totalLsb === null ? '未确认' : totalLsb.toFixed(4) + ' LSB'}</strong>。</p><p>总残差 + 3σ 模拟噪声：<strong>{bound === null ? '未确认' : bound.toFixed(4) + ' LSB · ' + (bound <= .5 ? '在 ½ LSB 预算内' : '超出 ½ LSB 预算')}</strong>。3σ 依赖独立高斯噪声假设，并非绝对误差保证；此项不重复计入量化噪声。</p><p>仅噪声限制的 SNR：<strong>{n.sndrDb.toFixed(2)} dB</strong>；等效位数 <strong>{n.enob.toFixed(2)} bit</strong>。以满幅正弦 RMS=VFS/√8 估算，包含量化噪声，未包含失真或上述确定性偏差。</p></div></>;
}
export function OpampAcquisitionBudget({ result, adc }: { result: SpiceResult; adc: AdcConfig }) {
  const [sampleCap, setSampleCap] = useSessionState("OpampAcquisitionBudget:OpampAcquisitionBudget:sampleCap", 4), [frontUv, setFrontUv] = useSessionState("OpampAcquisitionBudget:OpampAcquisitionBudget:frontUv", 10), [comparatorUv, setComparatorUv] = useSessionState("OpampAcquisitionBudget:OpampAcquisitionBudget:comparatorUv", 20), [referenceUv, setReferenceUv] = useSessionState("OpampAcquisitionBudget:OpampAcquisitionBudget:referenceUv", 10), [message, setMessage] = useSessionState("OpampAcquisitionBudget:OpampAcquisitionBudget:message", '');
  const inputs = { samplePf: Math.min(sampleCap, result.params.cl), frontUv, comparatorUv, referenceUv }, s = summarizeMos(result, adc);
  const snapshot: Bridge = { config: { version: 3, numerics: result.numerics ?? defaultMosNumerics, stimulus: result.stimulus ?? defaultMosStimulus, params: result.params, design: result.design!, adc, note: '' }, inputs, at: result.at, dynamicLsb: s.dynamicLsb, totalLsb: s.totalLsb };
  return <div className="measurement-section acquisition-budget"><h3>从运放建立到采集链精度预算</h3><p className="plot-note">沿用上方 {adc.bits} bit / {adc.fullScaleV} V / {adc.acquisitionUs} μs 条件；取 {numericsText(result.numerics)} 两次仿真的较大误差上界。CL={result.params.cl} pF 视为含 Cs 的总输出负载，Cs≤CL；未再次叠加独立 RC 建立误差。</p><div className="mos-design-grid">
    <label>采样电容 Cs<span><input aria-label="预算采样电容 Cs" type="number" min={.1} max={result.params.cl} step="any" value={inputs.samplePf} onChange={e => { const v = e.target.valueAsNumber; if (v >= .1 && v <= result.params.cl) setSampleCap(v); }}/>pF</span></label>
    {([{ label: '前端附加噪声', value: frontUv, set: setFrontUv }, { label: '比较器输入噪声', value: comparatorUv, set: setComparatorUv }, { label: '参考等效噪声', value: referenceUv, set: setReferenceUv }]).map(f => <label key={f.label}>{f.label}<span><input aria-label={f.label} type="number" min={0} max={500} step="any" value={f.value} onChange={e => { const v = e.target.valueAsNumber; if (v >= 0 && v <= 500) f.set(v); }}/>μV RMS</span></label>)}
    </div><BudgetTable adc={adc} inputs={inputs} dynamicLsb={s.dynamicLsb} totalLsb={s.totalLsb}/><p className="notice">建立仅验证 {stimulusText(result.stimulus)}、单位反馈、固定电容负载。噪声为输入参考、互不相关的行为预算；前端附加噪声须已含运放噪声。本次 SPICE 未模拟噪声、实际采样开关、注入、回踢或参考动态，满幅 SNR 是预算值，不能替代满幅瞬态与 FFT 验证。</p>
    <div className="button-row"><button onClick={() => setMessage(writeStored('mos-chain-budget-v1', snapshot) ? '已保存快照，可在综合设计单元查看。' : '浏览器存储不可用，快照未保存。')}>关联到综合设计单元</button><button onClick={() => download('opamp-acquisition-budget.json', JSON.stringify(snapshot, null, 2), 'application/json')}>导出预算 JSON</button><a href="#delta">查看综合设计 →</a></div>{message && <p role="status">{message}</p>}
  </div>;
}
export function LinkedMosBudget() {
  const [snapshot] = useSessionState("OpampAcquisitionBudget:LinkedMosBudget:snapshot", () => readStored<Bridge | null>('mos-chain-budget-v1', null, validateBridge));
  if (!snapshot) return <section className="panel linked-mos-budget"><h2>关联运放 MOS 实验</h2><p>在<a href="#opamp">运放补偿</a>运行管级 SPICE，将建立与噪声预算关联到这里。</p></section>;
  const { config, inputs, at, dynamicLsb, totalLsb } = snapshot;
  return <section className="panel linked-mos-budget"><h2>关联的运放 MOS 预算快照</h2><p>{compensationName(config.params.mode)} · Cc {config.params.cc} / CL {config.params.cl} pF · {config.adc.bits} bit / {config.adc.fullScaleV} V · 采集 {config.adc.acquisitionUs} μs</p><p className="plot-note">仿真于 {new Date(at).toLocaleString('zh-CN')}；这是手动关联的历史快照，不随当前设计更新，也未加入本单元 FFT。{stimulusText(config.stimulus)} · {numericsText(config.numerics)}、单位反馈；随机噪声为独立行为预算。</p><BudgetTable adc={config.adc} inputs={inputs} dynamicLsb={dynamicLsb} totalLsb={totalLsb}/><details><summary>快照尺寸 / 偏置</summary><pre>{JSON.stringify(config.design, null, 2)}</pre></details><a href="#opamp">返回运放实验重新验证 →</a></section>;
}
