import { lazy,Suspense,useEffect, useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { lessons, roadmap } from '../content';
import type { LessonId, Params } from '../models';
import { lessonIds } from '../courseSchema';
import { explorations } from '../explorations';
import type { Experiment } from '../storage';
import { download, isLegacyOpamp, maxExperimentBackupBytes, validateExperiments } from '../storage';
const ProjectBackup=lazy(()=>import('./ProjectBackup').then(m=>({default:m.ProjectBackup})));
export function Dialog({ title, onClose, children, wide = false, className = '' }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    window.dispatchEvent(new CustomEvent('signal-lab:mos-window-open',{detail:'native-dialog'}));
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''} ${className}`} onCancel={e => {
    // Escape must not dismiss a circuit preview that hosts an open MOS inspector.
    if (e.currentTarget.querySelector('.sch-mos-window')) e.preventDefault();
    else onClose();
  }} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-label={title}><div className="dialog-inner"><div className="dialog-header"><h2>{title}</h2><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20}/></button></div>{children}</div></dialog>;
}
export function Records({ records, lesson, note, setNote, onClose, onSave, onLoad, onCompare, onDelete, onImport }: { records: Experiment[]; lesson: LessonId; note: string; setNote: (v: string) => void; onClose: () => void; onSave: () => void; onLoad: (record: Experiment) => void; onCompare: (l: LessonId, p: Params) => void; onDelete: (id: string) => void; onImport: (r: Experiment[]) => void }) {
  const fileRef = useRef<HTMLInputElement>(null), [error, setError] = useState(''), [exportText, setExportText] = useState<string | null>(null), [copied, setCopied] = useState(false);
  return <Dialog title="实验记录与笔记" onClose={onClose}>
    <Suspense fallback={<p>正在加载学习项目备份…</p>}><ProjectBackup/></Suspense>
    <p className="muted">保存在当前浏览器。导出 JSON 可备份，或在另一台设备导入。</p><label className="note-label" htmlFor="notebook">{lessons[lesson].title} · 我的笔记</label><textarea id="notebook" value={note} maxLength={20000} placeholder="先写预测，再记录测量结果和解释。" onChange={e => setNote(e.target.value)}/><button className="primary" onClick={onSave}>保存当前实验</button>
    <div className="record-toolbar"><h3>已保存 {records.length} 条</h3><div className="button-row"><button disabled={!records.length} onClick={() => { setExportText(JSON.stringify(records, null, 2)); setCopied(false); }}><Download size={14}/>导出</button><button onClick={() => fileRef.current?.click()}><Upload size={14}/>导入</button><input type="file" accept=".json,application/json" ref={fileRef} hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { if (f.size > maxExperimentBackupBytes) throw new Error('备份文件不得超过 16 MiB'); const data = validateExperiments(JSON.parse(await f.text())); onImport(data); setError(''); } catch (err) { setError(err instanceof Error ? err.message : '导入失败'); } finally { e.target.value = ''; } }}/></div></div>
    {exportText !== null && <div className="backup-preview"><label className="note-label" htmlFor="backup-json">备份 JSON</label><textarea id="backup-json" readOnly value={exportText}/><div className="button-row"><button onClick={() => download('signal-lab-experiments.json', exportText, 'application/json')}>下载 JSON</button><button onClick={async () => { try { await navigator.clipboard.writeText(exportText); setCopied(true); } catch { setError('请在上方文本框中全选并复制备份内容。'); } }}>{copied ? '已复制' : '复制 JSON'}</button><button className="text-button" onClick={() => setExportText(null)}>收起</button></div><p className="muted">如果浏览器未保存下载文件，也可以复制备份文本。</p></div>}
    {error && <p role="alert" className="error-message">{error}</p>}
    {!records.length && <div className="empty-state"><h3>第一条记录，从一个预测开始。</h3><p>调好参数，写下解释，再保存。参数与笔记会一起保留。</p></div>}
    {records.map(r => <section className="record" key={r.id}><div className="record-heading"><strong>{lessons[r.lesson].title}{r.lesson === 'opamp' ? ` · 模型 v${r.modelVersion}` : ''}</strong><time>{new Date(r.at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></div><p className="mono">{Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join(' · ')}</p>{r.snapshot&&<div className="plot-note">完整实验 · {r.snapshot.route.tab} / {r.snapshot.route.page} · {Object.keys(r.snapshot.settings).length} 项专题配置<details><summary>保存的版本与恢复范围</summary><pre>{JSON.stringify(r.snapshot.versions,null,2)}</pre><p>恢复当前子页、课程参数、MOS 尺寸与激励、数值精度及该章保存的测量配置。</p></details></div>}{r.note && <p className="record-note">{r.note}</p>}{isLegacyOpamp(r) && <p className="notice">旧双极点模型记录已保留，可查看笔记与导出；它不对应新的 Miller / Ahuja 电路，不能直接载入或叠加。</p>}<div className="button-row"><button disabled={isLegacyOpamp(r)} onClick={() => onLoad(r)}>{r.snapshot?'恢复完整实验':'载入参数'}</button><button disabled={isLegacyOpamp(r)} onClick={() => onCompare(r.lesson, r.params)}>设为对照</button><button className="text-button danger" onClick={() => onDelete(r.id)}>删除</button></div></section>)}
  </Dialog>;
}
export function CourseMap({ onClose, onNavigate, completed, explorationDone = [], onReset }: { onClose: () => void; onNavigate: (lesson: LessonId) => void; completed: LessonId[]; explorationDone?: string[]; onReset: () => void }) {
  return <Dialog wide title="课程地图" onClose={onClose}><p className="article-intro">沿着数据采集链学习：模拟前端 → 采样 → 数据转换 → 数字输出 → SRAM 缓存。</p><p className="muted">{lessonIds.length} 个单元均可学习。每单元按原理讲解 → 交互实验 → 设计挑战 → 参考阅读展开；进入章节先学习概念与工作过程，再通过预测题和指标检查记录完成。</p><div className="course-map-progress"><span>短实验探索 <strong>{explorationDone.length} / {lessonIds.reduce((sum,id)=>sum+explorations[id].length,0)}</strong></span><span>设计挑战 <strong>{completed.length} / {lessonIds.length}</strong></span></div><div className="roadmap">{roadmap.map(({ id, title, description }, i) => <div key={id}><span className="roadmap-number">{String(i + 1).padStart(2, '0')}</span><div><h3>{title}</h3><p>{description}</p><small className="roadmap-status">已探索 {explorations[id].filter(s => explorationDone.includes(s.id)).length} / 3 · {completed.includes(id) ? "挑战已完成" : "挑战待完成"}</small></div><button onClick={() => onNavigate(id)}>{completed.includes(id) ? '复习' : '进入学习'}</button></div>)}</div><p className="notice">主线使用 8 位 SAR 逐位理解转换；综合项目独立使用 12 位理想采集链检查噪声和建立预算。SRAM 单元承接数字输出与缓存预算；数字 CMOS 单元补齐逻辑门、寄存器时序和 SAR 控制。首版深度为行为级系统与关键模块 SPICE，未包含完整晶体管级 ADC、存储器宏或版图流程。</p><button onClick={onReset}>重置挑战进度与预测答案</button></Dialog>;
}
