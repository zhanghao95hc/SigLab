import { CourseMosResults } from './CourseMosResults';
import { useSessionState } from '../useSessionState';
import { finerMosNumerics, mosPrecisionLevels, numericsText, sameMosNumerics } from '../mosNumerics';
import { MosLinearTransient } from './MosLinearTransient';
import { OpampFairComparison } from './OpampFairComparison';
import type { MosNumerics } from '../mosNumerics';
import { defaultMosStimulus, sameMosStimulus, stimulusText } from '../mosStimulus';
import { MosStimulusControls } from './MosStimulusControls';
import { OpampLargeSignal } from './OpampLargeSignal';
import { summarizeMos } from '../opampWorkbench';
import type { MosStimulus } from '../mosStimulus';
import { useEffect, useMemo, useState } from 'react';
import { Download, FlaskConical, LoaderCircle, Play } from 'lucide-react';
import type { Params } from '../models';
import { makeOpampMosNetlist } from '../opampMos';
import { compensationName } from '../opamp';
import { loopMetrics } from '../spiceAnalysis';
import { sameOpampMosParams } from '../spiceTypes';
import type { SpiceResult } from '../spiceTypes';
import { spiceStatusLabels } from '../spiceConnection';
import type { SpiceConnection } from '../spiceConnection';
import { download, readStored, writeStored } from '../storage';
import { sameMosDesign } from '../mosDesign';
import type { MosDesign } from '../mosDesign';
import { defaultAdcConfig, validateAdcConfig } from '../opampWorkbench';
import { MosRequestError, requestMos } from '../requestMos';
import { MosDesignWorkbench } from './MosDesignWorkbench';
import { OpampMosSchematic } from './OpampMosSchematic';
import { RetainedDetails } from './RetainedDetails';
import { OpampMosSweep } from './OpampMosSweep';
import { OpampAcquisitionBudget } from './OpampAcquisitionBudget';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { AdcMeasurement, OperatingPointModel, returnRows, StabilityMeasurement, timeText } from './OpampMeasurements';

const views = ['阶跃响应', '环路增益', '环路相位', '闭环增益', '建立误差', '内部节点', '电容电流'];
const stepWindows = [.5, 2, 20], colors = ['var(--trace-primary)', 'var(--trace-secondary)'];
type Attempt = { at: string; error: string; log: string | null };
function errorPoints(envelope: number[][], column: number, windowUs: number, lsbV: number) {
  const points: Series['points'] = [];
  let prior = Math.log10(Math.max(1e-9, envelope[0][column] / lsbV));
  for (const row of envelope) {
    if (row[0] > windowUs) break;
    if (points.length) points.push({ x: row[0], y: prior });
    prior = Math.log10(Math.max(1e-9, row[column] / lsbV)); points.push({ x: row[0], y: prior });
  }
  if (points.length && points.at(-1)!.x < windowUs) points.push({ x: windowUs, y: prior });
  return points;
}
export function OpampMosSpice({ page, onOpenSpice, params, connection, design, onDesign, onParams, stimulus, onStimulus, numerics, onNumerics }: { page:'spice'|'mos-sweep'|'fair-power'; onOpenSpice:()=>void; params: Params; connection: SpiceConnection; design: MosDesign; numerics: MosNumerics; onNumerics: (n: MosNumerics) => void; stimulus: MosStimulus; onStimulus: (s: MosStimulus) => void; onDesign: (d: MosDesign) => void; onParams: (p: Params) => void }) {
  const [results, setResults] = useSessionState<Partial<Record<number, SpiceResult>>>("OpampMosSpice:OpampMosSpice:results", {});
  const [attempts, setAttempts] = useSessionState<Partial<Record<number, Attempt>>>("OpampMosSpice:OpampMosSpice:attempts", {});
  const [busy, setBusy] = useSessionState<number[]>("OpampMosSpice:OpampMosSpice:busy", []), [view, setView] = useSessionState("OpampMosSpice:OpampMosSpice:view", 0), [stepWindow, setStepWindow] = useSessionState("OpampMosSpice:OpampMosSpice:stepWindow", 2);
  const [overlay, setOverlay] = useSessionState("OpampMosSpice:OpampMosSpice:overlay", true), [extracted, setExtracted] = useSessionState("OpampMosSpice:OpampMosSpice:extracted", false), [bilateral, setBilateral] = useSessionState("OpampMosSpice:OpampMosSpice:bilateral", false), [linearStep, setLinearStep] = useSessionState("OpampMosSpice:OpampMosSpice:linearStep", true);
  const [adc, setAdc] = useSessionState("OpampMosSpice:OpampMosSpice:adc", () => readStored('mos-adc-v1', defaultAdcConfig, validateAdcConfig)), [sweepBusy, setSweepBusy] = useSessionState("OpampMosSpice:sweepBusy", false), [storageError, setStorageError] = useSessionState("OpampMosSpice:OpampMosSpice:storageError", false);
  const { bits, fullScaleV, acquisitionUs } = adc;
  useEffect(() => { setStorageError(!writeStored('mos-adc-v1', adc)); }, [adc]);
  const result = results[params.mode], attempt = attempts[params.mode];
  const stale = Boolean(result && (!sameOpampMosParams(result.params, params) || !sameMosDesign(result.design, design) || !sameMosStimulus(result.stimulus, stimulus) || !sameMosNumerics(result.numerics, numerics)));
  const meshSensitive = Boolean(result?.convergence && (result.convergence.peakDeltaPct > 1 || (result.convergence.waveformDeltaV ?? 0) / (Math.abs((result.stimulus ?? defaultMosStimulus).stepMv) / 1000) > .01));
  const measured = useMemo(() => result ? loopMetrics(returnRows(result)) : null, [result]);
  const comparable = useMemo(() => [results[0], results[1]].filter((r): r is SpiceResult => Boolean(r && r.params.cc === params.cc && r.params.cl === params.cl && sameMosDesign(r.design, design) && sameMosStimulus(r.stimulus, stimulus) && sameMosNumerics(r.numerics, numerics))), [results, params.cc, params.cl, design, stimulus, numerics]);
  const name = compensationName(params.mode), filename = `opamp-${params.mode === 1 ? 'ahuja' : 'miller'}-mos`;
  async function run(modes: number[], p = params, d = design, input = stimulus, numeric = numerics) {
    const snapshot = { ...p }, designSnapshot = { ...d }, inputSnapshot = { ...input }, numericSnapshot = { ...numeric }, at = new Date().toISOString();
    setBusy(modes); setAttempts(prior => ({ ...prior, ...Object.fromEntries(modes.map(mode => [mode, { at, error: '', log: null }])) }));
    await Promise.allSettled(modes.map(async mode => {
      try {
        const data = await requestMos({ ...snapshot, mode }, designSnapshot, inputSnapshot, numericSnapshot);
        setResults(prior => ({ ...prior, [mode]: data }));
      } catch (error) { setAttempts(prior => ({ ...prior, [mode]: { at, error: error instanceof Error ? error.message : '无法连接本地仿真服务', log: error instanceof MosRequestError ? error.log : null } })); }
      finally { setBusy(prior => prior.filter(n => n !== mode)); }
    }));
  }
  const series = useMemo<Series[]>(() => {
    if(page!=='spice')return [];
    const list = overlay ? comparable : result && !stale ? [result] : [];
    const output: Series[] = list.flatMap(r => {
      const label = compensationName(r.params.mode), color = colors[r.params.mode];
      if (view === 6) return [1, 2].map(column => ({ label: label + (column === 1 ? ' I(Cc)' : ' I(CL)'), color: column === 1 ? color : 'var(--trace-blue)', dashed: r.params.mode === 0, points: (r.currents ?? []).filter(row => row[0] >= .9e-6 && row[0] <= (1 + stepWindow) * 1e-6).map(row => ({ x: (row[0] - 1e-6) * 1e6, y: row[column] * 1e6 })) }));
      if (view === 5) return [3, 4, ...(r.params.mode === 1 ? [5] : [])].filter(column => r.transient[0]?.length > column).map(column => ({ label: label + ' ' + ['v₁', 'tail', 'vb'][column - 3], color: column === 3 ? color : column === 4 ? 'var(--trace-blue)' : 'var(--trace-violet)', dashed: r.params.mode === 0, points: r.transient.filter(row => row[0] >= .9e-6 && row[0] <= (1 + stepWindow) * 1e-6).map(row => ({ x: (row[0] - 1e-6) * 1e6, y: (row[column] - r.transient[0][column]) * 1000 })) }));
      if (view === 0) {
        const lines: Series[] = [{ label: label + ' MOS', color, points: r.transient.filter(row => row[0] >= .9e-6 && row[0] <= (1 + stepWindow) * 1e-6).map(row => ({ x: (row[0] - 1e-6) * 1e6, y: (row[2] - r.transient[0][2]) * 1000 })) }];
        if (linearStep && r.linear?.transient) lines.push({ label: label + ' 工作点线性', color, dashed: true, points: r.linear.transient.filter(row => row[0] >= .9e-6 && row[0] <= (1 + stepWindow) * 1e-6).map(row => ({ x: (row[0] - 1e-6) * 1e6, y: (row[2] - r.linear!.transient![0][2]) * 1000 })) });
        return lines;
      }
      if (view === 4) return r.step ? [1, 2].map(column => ({ label: label + (column === 1 ? ' 动态' : ' 总误差'), color, dashed: column === 2, points: errorPoints(r.step!.envelope, column, stepWindow, fullScaleV / 2 ** bits) })) : [];
      const column = view === 1 ? 1 : view === 2 ? 2 : 3;
      const lines: Series[] = [{ label: label + ' MOS', color, points: r.ac.map(row => ({ x: Math.log10(row[0]), y: row[column] })) }];
      if (extracted && r.linear) lines.push({ label: label + ' 工作点等效', color, dashed: true, points: r.linear.ac.map(row => ({ x: Math.log10(row[0]), y: row[column] })) });
      if (bilateral && r.linear && view !== 3) lines.push({ label: label + ' 双向回路', color: r.params.mode ? 'var(--trace-violet)' : 'var(--trace-blue)', dashed: true, points: r.linear.ac.map(row => ({ x: Math.log10(row[0]), y: row[view === 1 ? 5 : 6] })) });
      return lines;
    });
    if (view === 0 && list.length) output.unshift({ label: 'Vin 增量', color: 'var(--trace-reference)', points: list[0].transient.filter(row => row[0] >= .9e-6 && row[0] <= (1 + stepWindow) * 1e-6).map(row => ({ x: (row[0] - 1e-6) * 1e6, y: (row[1] - (list[0].stimulus ?? defaultMosStimulus).baselineV) * 1000 })) });
    if (view === 4 && list.length) output.push({ label: '½ LSB', color: 'var(--trace-reference)', dashed: true, points: [{ x: 0, y: Math.log10(.5) }, { x: stepWindow, y: Math.log10(.5) }] });
    return output;
  }, [overlay, comparable, result, stale, view, stepWindow, fullScaleV, bits, extracted, bilateral, linearStep,page]);
  const pending = busy.length > 0 || sweepBusy, finer = finerMosNumerics(numerics);
  if(page==='mos-sweep')return <section className='panel'><OpampMosSweep numerics={numerics} params={params} design={design} stimulus={stimulus} adc={adc} disabled={pending || connection.status !== 'ready'} onBusy={setSweepBusy} onReplay={(p, d, a, input, numeric) => { setAdc(a); onParams(p); onDesign({ ...d }); onStimulus({ ...input }); onNumerics({ ...numeric }); void run([0, 1], p, d, input, numeric);onOpenSpice(); }}/></section>;
  if(page==='fair-power')return <section className='panel'><OpampFairComparison params={params} design={design} stimulus={stimulus} numerics={numerics} adc={adc} disabled={pending||connection.status!=='ready'} onBusy={setSweepBusy} onLoad={(r,config)=>{setAdc(config);onParams(r.params);onDesign(r.design!);onStimulus(r.stimulus??defaultMosStimulus);onNumerics(r.numerics??numerics);setResults(p=>({...p,[r.params.mode]:r}));onOpenSpice();}}/></section>;
  return <section className="panel spice-panel opamp-mos-spice">
    <div className="panel-title"><h2><FlaskConical size={18}/>MOS 管级 SPICE</h2><span className="engine-status" role="status">{spiceStatusLabels[connection.status]}</span></div>
    <p>{name} · {params.mode === 1 ? '10' : '7'} 个 MOS · 3.3 V · LEVEL 1。工作点、回路与闭环 AC、可调阶跃、电容电流及减半步长核对。</p>
    <RetainedDetails stateKey="opamp-spice-circuit"><summary>查看本次仿真电路</summary>{open=>open&&<OpampMosSchematic params={params} design={design} stimulus={stimulus} numerics={numerics}/>}</RetainedDetails>
    <p className="notice">Cc={params.cc} pF、CL={params.cl} pF 与右侧同步；W/L 和偏置由下方管级设计工作台控制。gmB 仅控制 gm-R-C 宏模型，MOS 缓冲器 gm 来自 M8 工作点。</p>
    <div className="button-row"><a href="#opamp/lab/mos-sweep">打开管级补偿扫描</a><a href="#opamp/lab/fair-power">打开同功耗补偿对比</a></div>
    <MosStimulusControls stimulus={stimulus} onStimulus={onStimulus} disabled={pending}/>
    <div className="measurement-section mos-numerics"><h3>瞬态数值精度</h3><div className="button-row"><label>MOS 瞬态精度 <select aria-label="MOS 瞬态精度" disabled={pending} value={numerics.maxStepNs} onChange={e => onNumerics({ maxStepNs: Number(e.target.value) })}>{mosPrecisionLevels.map((n, i) => <option key={n} value={n}>{['标准', '加密', '精细'][i]} · {n} / {n / 2} ns</option>)}</select></label><button disabled={pending || connection.status !== 'ready' || !finer} onClick={() => { if (finer) { onNumerics(finer); void run([0, 1], params, design, stimulus, finer); } }}>{finer ? '加密步长并重跑' : '已达最细档'}</button></div><p className="plot-note">每档分别以 {numericsText(numerics)} 作为最大求解步长运行两次；加密会增加计算时间。比较完整波形差及边沿 / 电流测量，仍敏感时保留提示；达到最细档不代表已经收敛，也不验证工艺模型精度。</p></div>
    <MosDesignWorkbench numerics={numerics} onNumerics={onNumerics} params={params} design={design} onDesign={onDesign} stimulus={stimulus} onStimulus={onStimulus} onParams={onParams} adc={adc} onAdc={setAdc} result={stale ? undefined : result} disabled={pending}/>
    {storageError && <p className="notice">ADC 条件无法保存到浏览器，请导出 MOS 配置备份。</p>}
    <div className="button-row"><button className="primary" onClick={() => run([0, 1])} disabled={pending || connection.status !== 'ready'}>{pending ? <LoaderCircle className="spin" size={16}/> : <Play size={15}/>} {busy.length ? `正在仿真 · 剩余 ${busy.length} 组` : sweepBusy ? '批量扫描进行中' : '运行两种补偿'}</button><button onClick={() => run([params.mode])} disabled={pending || connection.status !== 'ready'}>运行当前 MOS</button><button onClick={() => download(filename + '.cir', makeOpampMosNetlist(params, numerics.maxStepNs, design, stimulus), 'text/plain;charset=utf-8')}><Download size={15}/>下载 MOS 网表</button></div>
    <SpiceConnectionNotice connection={connection}/>
    {[0, 1].map(mode => attempts[mode]?.error && <p key={mode} className="error-message" role="alert">{compensationName(mode)}：{attempts[mode]!.error}；保留此前成功结果。</p>)}
    {stale && <p className="notice" role="status">Cc、CL、尺寸、偏置、输入激励或瞬态精度已更改，当前模式结果已过期；请重新仿真。</p>}
    {result && !stale && <div className="spice-result">
      <p className="success-line">{attempt?.error ? '显示此前成功结果' : '运行完成'} · {result.engine} · {result.model} · {new Date(result.at).toLocaleTimeString('zh-CN', { hour12: false })}</p>
      <div className="metrics mos-spice-metrics"><div><span>输出工作点</span><strong>{result.op.vout.toFixed(5)} V</strong></div><div><span>静态功耗</span><strong>{(3.3 * result.op.idd * 1000).toFixed(3)} mW</strong></div><div><span>双向回路 PM</span><strong>{measured ? measured.pm.toFixed(2) + '°' : '未确认'}</strong></div><div><span>超调 · 相对最终增量</span><strong>{result.step?.overshootPct === null || result.step?.overshootPct === undefined ? '未确认' : result.step.overshootPct.toFixed(2) + '%'}</strong></div></div>
      {measured && measured.pm < 45 && <p className="notice">当前相位裕度低于 45°，请结合闭环极点和振铃调整 Cc、CL。当前偏置下 Ahuja 不保证优于 Miller。</p>}
      {result.devices?.some(m => m.region !== '饱和') && <p className="notice">{result.devices.filter(m => m.region !== '饱和').map(m => `${m.id}：${m.region}`).join('；')}。当前偏置未满足全管饱和设计条件，请检查尺寸、支路平衡和余量。</p>}
      <div className="plot-tabs" role="group" aria-label="MOS SPICE 测量视图">{views.map((label, i) => <button key={label} aria-pressed={view === i} className={view === i ? 'active' : ''} onClick={() => setView(i)}>{label}</button>)}</div>
      <div className="measurement-switches"><label><input type="checkbox" checked={overlay} onChange={e => setOverlay(e.target.checked)}/>叠加两种补偿</label>{view === 0 && <label><input type="checkbox" checked={linearStep} onChange={e => setLinearStep(e.target.checked)}/>工作点线性瞬态</label>}{view > 0 && view < 4 && <><label><input type="checkbox" checked={extracted} onChange={e => setExtracted(e.target.checked)}/>工作点等效核对</label>{view !== 3 && <label><input type="checkbox" checked={bilateral} onChange={e => setBilateral(e.target.checked)}/>双向回路</label>}</>}</div>
      {(view === 0 || view >= 4) && <div className="step-window" role="group" aria-label="MOS 阶跃观察窗口">{stepWindows.map(value => <button key={value} aria-pressed={stepWindow === value} className={stepWindow === value ? 'active' : ''} onClick={() => setStepWindow(value)}>0–{value} μs</button>)}</div>}
      <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
      <Plot title={`MOS ${views[view]}`} series={series} xLabel={view === 0 || view >= 4 ? '阶跃后时间 / μs' : '频率 / Hz'} yLabel={view === 6 ? '电容电流 / μA' : view === 4 ? '误差上界 / LSB（对数）' : view === 0 || view === 5 ? '电压增量 / mV' : view === 2 ? '相位 / °' : '增益 / dB'} formatX={view === 0 || view >= 4 ? undefined : value => '10^' + value.toFixed(1)} formatY={view === 4 ? value => (10 ** value).toExponential(1) : undefined}/>
      <p className="plot-note">{view === 6 ? '直接读取同次 MOS 瞬态的电容电流；正向均从 Vout 流入电容。' : view === 5 ? '内部节点 v₁、tail、vb 各减去自己的直流工作点；直接读取同一次 MOS 瞬态，不使用宏模型近似。' : view === 0 ? `${stimulusText(result.stimulus)}；各 Vout 减去自己的初始工作点。实线为 MOS，虚线为工作点提取网络的线性预测。` : view === 4 ? `误差包络基于完整求解采样，单位由 ${bits} bit / ${fullScaleV} V 定义；虚线总误差包含静态偏差。` : 'MOS 实线为电压注入回路或单位反馈 AC；同色虚线为工作点提取网络的对应响应。双向回路另用蓝/紫虚线，保留反向传输与端口加载。'}只有相同 Cc、CL、尺寸、偏置、输入激励及瞬态精度的结果才参与叠加。</p>
      {result.convergence && <p className={meshSensitive ? 'notice' : 'plot-note'}>最大步长 {result.convergence.stepNs}→{result.convergence.halfStepNs} ns 核对：最大波形差 {((result.convergence.waveformDeltaV ?? 0) * 1000).toFixed(4)} mV；峰值差占输入阶跃 {result.convergence.peakDeltaPct.toFixed(3)}%，终值差 {(result.convergence.finalDeltaV * 1e6).toFixed(4)} μV。{meshSensitive && '波形或峰值差超过输入幅度的 1%，仍对步长敏感；请加密重跑。'}</p>}
      <MosLinearTransient results={comparable}/>
      <OpampLargeSignal result={result}/>
      <StabilityMeasurement result={result}/>
      {result.step && <AdcMeasurement stimulus={result.stimulus} step={result.step} fineStep={result.convergence?.fineStep} bits={bits} fullScaleV={fullScaleV} acquisitionUs={acquisitionUs} onBits={bits => setAdc(a => ({ ...a, bits }))} onFullScale={fullScaleV => setAdc(a => ({ ...a, fullScaleV }))} onAcquisition={acquisitionUs => setAdc(a => ({ ...a, acquisitionUs }))}/>}
      {result.step && <OpampAcquisitionBudget result={result} adc={adc}/>}
      <OperatingPointModel result={result} onDownload={() => download(filename + '-linear.cir', result.linear!.netlist, 'text/plain;charset=utf-8')}/>
      <p className="plot-note">饱和余量 = |VDS|−|VDSAT|。{params.mode === 1 && `M8 gm=${((result.devices?.find(m => m.id === 'M8')?.gm || 0) * 1000).toFixed(4)} mS；vb=${result.op.vb.toFixed(4)} V。`}通用 LEVEL 1 与示意寄生，未使用工艺 PDK。</p>
      <div className="button-row"><button onClick={() => download(filename + '-spice.json', JSON.stringify({ ...result, adc, columns: { nodes: ['time_s', ...(result.nodes?.names.map(n => n + '_V') ?? [])], transient: ['time_s', 'vip_V', 'vout_V', 'v1_V', 'tail_V', ...(result.params.mode ? ['vb_V'] : [])], currents: ['time_s', 'I_Cc_A_vout_to_comp', 'I_CL_A_vout_to_vss'], linearTransient: ['time_s', 'vip_increment_V', 'vout_increment_V'] } }, null, 2), 'application/json')}><Download size={15}/>导出 MOS 结果 JSON</button><button onClick={() => download(filename + '-ac.csv', 'frequency_Hz,voltage_loop_dB,voltage_loop_phase_deg,closed_dB,closed_phase_deg\n' + result.ac.map(row => row.join(',')).join('\n'), 'text/csv;charset=utf-8')}><Download size={15}/>AC CSV</button><button onClick={() => download(filename + '-transient.csv', 'time_s,vip_V,vout_V,v1_V,tail_V' + (result.params.mode ? ',vb_V' : '') + '\n' + result.transient.map(row => row.join(',')).join('\n'), 'text/csv;charset=utf-8')}>瞬态 CSV</button><button onClick={() => download(filename + '-currents.csv', 'time_s,I_Cc_A_vout_to_comp,I_CL_A_vout_to_vss\n' + (result.currents ?? []).map(row => row.join(',')).join('\n'), 'text/csv;charset=utf-8')}>电流 CSV</button>{result.linear?.transient && <button onClick={() => download(filename + '-linear-transient.csv', 'time_s,vip_increment_V,vout_increment_V\n' + result.linear!.transient!.map(row => row.join(',')).join('\n'), 'text/csv;charset=utf-8')}>线性瞬态 CSV</button>}</div><p className="plot-note">JSON / CSV 波形为显示采样，4 μs 后抽稀；建立、波形差、边沿、电流峰值和电荷测量使用抽稀前的全部求解数据。</p>
    </div>}
    {comparable.length === 2 && <div className="mos-spice-comparison"><h3>相同 Cc / CL · MOS 结果对比</h3><div className="table-scroll"><table aria-label="MOS 补偿对比"><thead><tr><th>补偿</th><th>双向 PM</th><th>交越 / MHz</th><th>超调</th><th>2% 建立</th><th>½ LSB 动态建立</th><th>静态功耗</th></tr></thead><tbody>{comparable.map(r => { const m = loopMetrics(returnRows(r)), summary = summarizeMos(r, adc); return <tr key={r.params.mode}><td>{compensationName(r.params.mode)}</td><td>{m ? m.pm.toFixed(2) + '°' : '未确认'}</td><td>{m ? (m.unity / 1e6).toFixed(3) : '未确认'}</td><td>{r.step?.overshootPct === null || r.step?.overshootPct === undefined ? '未确认' : r.step.overshootPct.toFixed(2) + '%'}</td><td>{timeText(summary.settling2Us)}</td><td>{timeText(summary.dynamicUs)}</td><td>{(3.3 * r.op.idd * 1000).toFixed(3)} mW</td></tr>; })}</tbody></table></div><p className="plot-note">当前 ADC 条件：{bits} bit / {fullScaleV} V。两组尺寸与核心偏置相同，Ahuja 增加缓冲支路，未约束相同总功耗；{stimulusText(stimulus)}；建立时间取两种步长中较大值。</p></div>}
    {comparable.length === 2 && <div className="mos-spice-comparison"><h3>相同激励 · 边沿与电流对比</h3><div className="table-scroll"><table aria-label="MOS 边沿电流对比"><thead><tr><th>补偿</th><th>10–90% / V·μs⁻¹ · 粗 / 细</th><th>|I(Cc)|峰值 / μA · 粗 / 细</th><th>|I(CL)|峰值 / μA · 粗 / 细</th></tr></thead><tbody>{comparable.map(r => <tr key={r.params.mode}><td>{compensationName(r.params.mode)}</td><td>{r.largeSignal?.edge.averageVus?.toFixed(3) ?? '未确认'} / {r.convergence?.fineLargeSignal?.edge.averageVus?.toFixed(3) ?? '未确认'}</td><td>{r.largeSignal ? (r.largeSignal.cc.peakAbsA * 1e6).toFixed(3) : '未确认'} / {r.convergence?.fineLargeSignal ? (r.convergence.fineLargeSignal.cc.peakAbsA * 1e6).toFixed(3) : '未确认'}</td><td>{r.largeSignal ? (r.largeSignal.cl.peakAbsA * 1e6).toFixed(3) : '未确认'} / {r.convergence?.fineLargeSignal ? (r.convergence.fineLargeSignal.cl.peakAbsA * 1e6).toFixed(3) : '未确认'}</td></tr>)}</tbody></table></div><p className="plot-note">平均斜率针对本次边沿，峰值电流含初始尖峰和振铃。先比较 ±500 mV，再恢复 10 mV；若要判断压摆限制，需结合近似恒定的电流平台，不能只比较一个峰值。</p></div>}
    {comparable.length < 2 && <p className="plot-note">点击“运行两种补偿”生成相同 Cc、CL 下的两组 MOS 曲线和对比表。更改参数后不会混用旧结果。</p>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy.includes(params.mode)} failed={Boolean(attempt?.error)}/><SpiceLog key={attempt?.at || params.mode} lesson={filename} log={attempt?.error ? attempt.log : result?.log ?? null} at={attempt?.error ? attempt.at : result?.at || ''} busy={busy.includes(params.mode)} failed={Boolean(attempt?.error)} stale={stale}/>
  </section>;
}
