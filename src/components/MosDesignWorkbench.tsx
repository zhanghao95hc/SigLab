import { useSessionState,useStoredSessionState } from '../useSessionState';
import { validateMosDraft } from '../readingState';
import { RetainedDetails } from './RetainedDetails';
import { numericsText } from '../mosNumerics';
import type { MosNumerics } from '../mosNumerics';
import { stimulusText } from '../mosStimulus';
import type { MosStimulus } from '../mosStimulus';
import { useRef, useState } from 'react';
import type { Params } from '../models';
import { defaultMosDesign, mosDesignFields, mosPresets, validateMosDesign } from '../mosDesign';
import type { MosDesign } from '../mosDesign';
import { download, readStored, writeStored } from '../storage';
import { summarizeMos, validateMosCheckpoint, validateMosRecords } from '../opampWorkbench';
import type { AdcConfig, MosCheckpoint, MosRecord } from '../opampWorkbench';
import type { SpiceResult } from '../spiceTypes';
import { compensationName } from '../opamp';
import { NumericParameter } from './NumericParameter';
export function MosDesignWorkbench({ params, design, onDesign, onParams, adc, onAdc, result, disabled, stimulus, onStimulus, numerics, onNumerics }: { params: Params; design: MosDesign; numerics: MosNumerics; onNumerics: (n: MosNumerics) => void; stimulus: MosStimulus; onStimulus: (s: MosStimulus) => void; onDesign: (d: MosDesign) => void; onParams: (p: Params) => void; adc: AdcConfig; onAdc: (a: AdcConfig) => void; result?: SpiceResult; disabled: boolean }) {
  const [records, setRecords] = useSessionState<MosRecord[]>("MosDesignWorkbench:MosDesignWorkbench:records", () => readStored('mos-records-v1', [], validateMosRecords));
  const [note, setNote] = useStoredSessionState("mos-note-draft", "mos-note-draft-v1", '', validateMosDraft), [message, setMessage] = useSessionState("MosDesignWorkbench:MosDesignWorkbench:message", ''), [draft, setDraft] = useSessionState("MosDesignWorkbench:MosDesignWorkbench:draft", '');
  const fileInput = useRef<HTMLInputElement>(null);
  const config = (): MosCheckpoint => ({ version: 3, numerics: { ...numerics }, stimulus: { ...stimulus }, params: { ...params }, design: { ...design }, adc: { ...adc }, note });
  function store(next: MosRecord[]) { setRecords(next); setMessage(writeStored('mos-records-v1', next) ? 'MOS 配置已保存到此浏览器。' : '浏览器存储不可用，请导出配置备份。'); }
  function load(c: MosCheckpoint) { onParams(c.params); onDesign(c.design); onAdc(c.adc); onStimulus(c.stimulus); onNumerics(c.numerics); setNote(c.note); setDraft(''); setMessage('已载入配置。旧波形不会被恢复，请重新运行确认。'); }
  return <div className="measurement-section mos-design-workbench">
    <h3>管级设计工作台</h3><p className="plot-note">尺寸和偏置直接进入 MOS 网表、上方原理图及工作点提取；修改后原结果失效。两种补偿共享核心器件，Ahuja 另加 M8–M10。预设用于探索，需实际运行验收。</p>
    <div className="mos-presets">{mosPresets.map(p => <button disabled={disabled} key={p.name} onClick={() => { onDesign({ ...p.design }); onParams({ ...params, cc: p.cc, cl: p.cl }); setDraft(''); setMessage(`已载入“${p.name}”，请运行两种补偿。`); }}><strong>{p.name}</strong><span>{p.detail}</span></button>)}</div>
    <details><summary>调节 W / L 与偏置电压</summary><div className="mos-design-grid">{mosDesignFields.map(f => <label key={f.key}>{f.label}<span><NumericParameter label={f.label} min={f.min} max={f.max} step={f.step} disabled={disabled} value={design[f.key]} onValue={v => onDesign(validateMosDesign({ ...design, [f.key]: v }))}/>{f.unit}</span></label>)}</div><button disabled={disabled} onClick={() => onDesign({ ...defaultMosDesign })}>恢复参考尺寸 / 偏置</button><p className="plot-note">M1/M2 和 M3/M4 成对调整；L 为全部器件公共长度。偏置端为理想电压源，未包含偏置发生器启动、工艺角或失配。允许探索不合理偏置，请结合工作区与日志判断。</p></details>
    <RetainedDetails stateKey="mos-records"><summary>MOS 实验记录与可复现配置</summary><label className="mos-note">本次设计笔记<textarea aria-label="MOS 设计笔记" value={note} maxLength={2000} onChange={e => setNote(e.target.value)} placeholder="记录假设、观察和待验证的问题"/></label><div className="button-row"><button disabled={disabled} onClick={() => store([{ ...config(), id: crypto.randomUUID(), at: new Date().toISOString(), summary: result ? summarizeMos(result, adc) : null }, ...records].slice(0, 20))}>保存 MOS 配置</button><button onClick={() => download('opamp-mos-config.json', JSON.stringify(config(), null, 2), 'application/json')}>导出配置 JSON</button><button disabled={disabled} onClick={() => fileInput.current?.click()}>导入配置文件</button></div><input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { if (file.size > 16384) throw new Error('配置文件不得大于 16 KiB'); load(validateMosCheckpoint(JSON.parse(await file.text()))); } catch (error) { setMessage(error instanceof Error ? error.message : '导入失败'); } }}/><label className="mos-note">或粘贴配置 JSON<textarea aria-label="MOS 配置 JSON" value={draft} maxLength={16384} onChange={e => setDraft(e.target.value)}/></label><button disabled={disabled || !draft.trim()} onClick={() => { try { load(validateMosCheckpoint(JSON.parse(draft))); } catch (error) { setMessage(error instanceof Error ? error.message : '导入失败'); } }}>校验并载入配置</button>
      <p className="plot-note">最多 20 条，保存尺寸、偏置、Cc/CL、输入激励、瞬态精度、ADC 条件与笔记（v3，兼容 v1 / v2）。原始波形和日志请单独导出；重载配置后重新仿真。</p>
      {records.map(r => <div className="mos-record" key={r.id}><div><strong>{compensationName(r.params.mode)} · Cc {r.params.cc} / CL {r.params.cl} pF</strong><small>{new Date(r.at).toLocaleString('zh-CN')} · {r.adc.bits} bit · VBP {r.design.vbp} V · {stimulusText(r.stimulus)} · {numericsText(r.numerics)}</small>{r.note && <p>{r.note}</p>}</div><button disabled={disabled} onClick={() => load(r)}>载入配置</button><button onClick={() => store(records.filter(item => item.id !== r.id))}>删除</button></div>)}
    </RetainedDetails>{message && <p role="status" className="plot-note">{message}</p>}
  </div>;
}
