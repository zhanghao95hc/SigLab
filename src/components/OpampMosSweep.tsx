import { useSessionState } from '../useSessionState';
import { numericsText, sameMosNumerics } from '../mosNumerics';
import type { MosNumerics } from '../mosNumerics';
import { sameMosStimulus, stimulusText } from '../mosStimulus';
import type { MosStimulus } from '../mosStimulus';
import type { Params } from '../models';
import { sameMosDesign } from '../mosDesign';
import type { MosDesign } from '../mosDesign';
import { parseSweepAxis, summarizeMos } from '../opampWorkbench';
import type { AdcConfig, MosSummary } from '../opampWorkbench';
import { MosRequestError, requestMos } from '../requestMos';
import { compensationName } from '../opamp';
import { download } from '../storage';
type SweepRow = { params: Params; summary: MosSummary | null; error: string; log: string | null };
type Sweep = { numerics: MosNumerics; stimulus: MosStimulus; design: MosDesign; adc: AdcConfig; at: string; rows: SweepRow[]; total: number };
const number = (v: number | null | undefined, digits = 2) => v == null ? '未确认' : v.toFixed(digits);
export function OpampMosSweep({ params, design, stimulus, numerics, adc, disabled, onBusy, onReplay }: { params: Params; design: MosDesign; stimulus: MosStimulus; numerics: MosNumerics; adc: AdcConfig; disabled: boolean; onBusy: (b: boolean) => void; onReplay: (p: Params, d: MosDesign, a: AdcConfig, s: MosStimulus, n: MosNumerics) => void }) {
  const [cc, setCc] = useSessionState("OpampMosSweep:OpampMosSweep:cc", '1, 2, 4'), [cl, setCl] = useSessionState("OpampMosSweep:OpampMosSweep:cl", '4, 10, 30');
  const [sweep, setSweep] = useSessionState<Sweep | null>("OpampMosSweep:OpampMosSweep:sweep", null), [running, setRunning] = useSessionState("OpampMosSweep:OpampMosSweep:running", false), [message, setMessage] = useSessionState("OpampMosSweep:OpampMosSweep:message", '');
  const [control,setControl]=useSessionState<AbortController|null>('opamp-mos-sweep-control',null);
  async function run() {
    let ccs: number[], cls: number[];
    try { ccs = parseSweepAxis(cc, .2, 12); cls = parseSweepAxis(cl, 1, 50); } catch (e) { setMessage((e as Error).message); return; }
    const snapshot: Sweep = { numerics: { ...numerics }, stimulus: { ...stimulus }, design: { ...design }, adc: { ...adc }, at: new Date().toISOString(), rows: [], total: ccs.length * cls.length * 2 };
    const job=new AbortController();setControl(job);setRunning(true);onBusy(true);setSweep({ ...snapshot });setMessage('');
    try {
      for (const load of cls) {
        for (const cap of ccs) {
          if (job.signal.aborted) break;
          const rows = await Promise.all([0, 1].map(async (mode): Promise<SweepRow> => {
            const p = { ...params, cc: cap, cl: load, mode };
            try { const r = await requestMos(p, snapshot.design, snapshot.stimulus, snapshot.numerics); return { params: p, summary: summarizeMos(r, snapshot.adc), error: '', log: null }; }
            catch (e) { return { params: p, summary: null, error: e instanceof Error ? e.message : '仿真失败', log: e instanceof MosRequestError ? e.log : null }; }
          }));
          snapshot.rows.push(...rows);
          setSweep({ ...snapshot, rows: [...snapshot.rows] });
        }
        if (job.signal.aborted) break;
      }
      setMessage(`${job.signal.aborted ? '已停止' : '扫描完成'} · ${snapshot.rows.length}/${snapshot.total} 组 · ${snapshot.rows.filter(r => r.error).length} 组失败。`);
    } finally {setControl(null);onBusy(false);setRunning(false);}
  }
  return <div className="measurement-section mos-sweep"><h3>Cc / CL 双补偿扫描</h3><p className="plot-note">每轴最多 3 点，共最多 18 次真实 MOS 仿真，每次含工作点、AC 和减半步长验证。同一 Cc/CL 的两种补偿并行运行；失败保留诊断，继续其余点。</p>
    <div className="sweep-inputs"><label>Cc / pF<input aria-label="扫描 Cc 列表" value={cc} onChange={e => setCc(e.target.value)} disabled={disabled}/></label><label>CL / pF<input aria-label="扫描 CL 列表" value={cl} onChange={e => setCl(e.target.value)} disabled={disabled}/></label></div>
    <div className="button-row"><button disabled={disabled} onClick={run}>扫描两种补偿</button>{running && <button disabled={control?.signal.aborted} onClick={()=>{control?.abort();setMessage('将在当前两组仿真完成后停止。');}}>完成当前组后停止</button>}</div>
    {sweep && <><p role="status">{running ? '正在扫描' : '本次扫描'} · {sweep.rows.length} / {sweep.total} 组 · {sweep.adc.bits} bit / {sweep.adc.fullScaleV} V / {sweep.adc.acquisitionUs} μs · {stimulusText(sweep.stimulus)} · {numericsText(sweep.numerics)}</p>{(!sameMosDesign(sweep.design, design) || !sameMosStimulus(sweep.stimulus, stimulus) || !sameMosNumerics(sweep.numerics, numerics)) && <p className="notice">尺寸、偏置、输入激励或精度已更改；下表保留扫描时的配置。复跑会恢复该次尺寸、偏置、输入激励和精度。</p>}<div className="table-scroll"><table aria-label="Cc CL MOS 扫描结果"><thead><tr><th>CL / Cc · pF</th><th>补偿</th><th>工作区 / 极点</th><th>双向 PM</th><th>功耗 / mW</th><th>2% / μs</th><th>动态 / 总残差 · LSB</th><th>操作</th></tr></thead><tbody>{sweep.rows.map((r, i) => <tr key={i}><td>{r.params.cl} / {r.params.cc}</td><td>{compensationName(r.params.mode)}</td><td>{r.summary ? (r.summary.saturated ? '全饱和' : '有非饱和') + ' / ' + (r.summary.stable === null ? '极点未确认' : r.summary.stable ? 'LHP' : '非稳定') : <details><summary>失败 · 查看原因</summary><p>{r.error}</p><pre>{r.log || '服务未提供 SPICE 日志。'}</pre></details>}</td><td>{number(r.summary?.pm)}°</td><td>{number(r.summary?.powerMw, 3)}</td><td>{number(r.summary?.settling2Us, 4)}</td><td>{number(r.summary?.dynamicLsb, 4)} / {number(r.summary?.totalLsb, 4)}</td><td><button disabled={disabled} onClick={() => onReplay(r.params, sweep.design, sweep.adc, sweep.stimulus, sweep.numerics)}>载入并复跑</button></td></tr>)}</tbody></table></div><p className="plot-note">残差取两种步长的较大上界，含静态偏差的总残差与动态残差分别报告。LHP 仅说明本工作点的小信号闭环极点；未确认不会判为通过。扫描保存摘要，复跑生成完整波形和日志。</p>
      <div className="button-row"><button disabled={running || !sweep.rows.length} onClick={() => download('opamp-mos-sweep.json', JSON.stringify(sweep, null, 2), 'application/json')}>导出扫描 JSON</button><button disabled={running || !sweep.rows.length} onClick={() => { const rows = sweep.rows.map(r => [sweep.numerics.maxStepNs, sweep.numerics.maxStepNs / 2, sweep.stimulus.baselineV, sweep.stimulus.stepMv, sweep.stimulus.riseNs, r.params.cl, r.params.cc, r.params.mode, r.summary?.pm, r.summary?.powerMw, r.summary?.settling2Us, r.summary?.dynamicLsb, r.summary?.totalLsb, r.summary?.saturated, r.summary?.stable, '"' + r.error.replaceAll('"', '""') + '"'].map(v => v ?? '').join(',')); download('opamp-mos-sweep.csv', 'max_step_ns,verification_step_ns,baseline_V,step_mV,edge_ns,CL_pF,Cc_pF,mode,PM_deg,power_mW,settling2_us,dynamic_LSB,total_LSB,all_saturated,closed_stable,error\n' + rows.join('\n'), 'text/csv;charset=utf-8'); }}>导出扫描 CSV</button></div>
    </>}{message && <p role="status" className="plot-note">{message}</p>}
  </div>;
}
