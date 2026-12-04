import { useRef,useState } from 'react';
import { Copy, Download, Terminal } from 'lucide-react';
import { download as downloadFile } from '../storage';
import { useSessionScope } from '../useSessionState';
import { lessonIds } from '../courseSchema';
import type { LessonId } from '../models';
import { courseHref } from '../coursePages';
import type { SimulationProvenance } from '../simulationProvenance';
import { SimulationProvenanceDetails } from './SimulationProvenanceDetails';

export function SpiceLog({ lesson, log, at, busy, failed, stale, provenance }: { lesson: string; log: string | null; at: string; busy: boolean; failed: boolean; stale: boolean; provenance?: SimulationProvenance }) {
  const surface=useRef<HTMLElement>(null);function download(name:string,content:string,type:string){downloadFile(name,content,type,surface.current?.ownerDocument);}
  const scope=useSessionScope();
  const [message, setMessage] = useState('');
  if (!busy && log === null && !failed) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(log || ''); setMessage('日志已复制'); }
    catch { setMessage('复制失败，请选择日志文本或下载文件。'); }
  }
  return <section ref={surface} className="spice-log" aria-label="SPICE 仿真日志">
    <div className="spice-log-header"><h3><Terminal size={16}/>SPICE 仿真日志</h3><div className="button-row">
      <button onClick={copy} disabled={busy || !log}><Copy size={14}/>复制日志</button>
      <button onClick={() => download(`${lesson}-spice.log`, log || '', 'text/plain;charset=utf-8')} disabled={busy || !log}><Download size={14}/>下载日志</button>
    </div></div>
    <p className="spice-log-meta">{busy ? '正在运行，结束后打印标准输出和错误输出。' : `${failed ? '执行失败' : '运行完成'}${stale ? ' · 对应上次运行参数' : ''} · `}{!busy && <time dateTime={at}>{new Date(at).toLocaleString('zh-CN', { hour12: false })}</time>}</p>
    {!busy&&!failed&&log&&lessonIds.includes(scope as LessonId)&&<a href={courseHref(scope as LessonId,'lab','measurements')}>打开本章测量窗口与频谱</a>}
    {!busy && <SimulationProvenanceDetails provenance={provenance}/>}
    <pre tabIndex={0} aria-label="ngspice 日志输出">{busy ? '正在运行 ngspice…' : log || (failed ? '此次请求未返回引擎日志，请查看上方错误提示。' : '引擎没有输出日志。')}</pre>
    {message && <p className="spice-log-message" role="status">{message}</p>}
  </section>;
}
