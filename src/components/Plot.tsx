import { memo, useContext, useEffect, useId, useRef, useState } from 'react';
import { LinkedPlotCursor } from './LinkedPlots';
import type { Point } from '../models';
import type { WavePoint } from '../workbenchWaveforms';
import { displayWaveWindow, nearestWavePoint, waveMetadata, wavePath } from '../waveDisplay';
import { observeElementWidth } from '../observeElementWidth';
export type Series = { label: string; color: string; points: Point[]; dashed?: boolean };
type PlotSeries=Omit<Series,'points'>&{points:WavePoint[]};
// Cursor movement does not change trace geometry. Keep long FFT paths out of that render work.
const Trace = memo(function Trace({ trace, xmin, xmax, ymin, ymax, w, h }: { trace: PlotSeries; xmin: number; xmax: number; ymin: number; ymax: number; w: number; h: number }) {
  const xx = (v: number) => 64 + (v - xmin) / Math.max(1e-12, xmax - xmin) * (w - 84);
  const yy = (v: number) => h - 43 - (v - ymin) / Math.max(1e-12, ymax - ymin) * (h - 59);
  const points=displayWaveWindow(trace.points,xmin,xmax);
  return <g><path d={wavePath(points,xx,yy)} fill="none" strokeLinecap="round" stroke={trace.color} strokeWidth="2.2" strokeDasharray={trace.dashed ? '6 5' : undefined} vectorEffect="non-scaling-stroke"/>{trace.points.length <= 10 && <g fill={trace.color}>{trace.points.map((p, i) => p.y!==null&&<circle key={i} cx={xx(p.x)} cy={yy(p.y)} r="2.5"/>)}</g>}</g>;
});
export function Plot({ series, xLabel, yLabel, xDomain, yDomain, xTicks, yTicks, formatX, formatY, title, square = false, marker, highlightedLabel, measurementWindow }: { series: PlotSeries[]; xLabel: string; yLabel: string; xDomain?: [number, number]; yDomain?: [number, number]; xTicks?: number[]; yTicks?: number[]; formatX?: (v: number) => string; formatY?: (v: number) => string; title: string; square?: boolean; marker?: { x: number; label: string }; highlightedLabel?: string; measurementWindow?:{start:number;stop:number} }) {
  const [hover, setHover] = useState<number | null>(null);
  const [localPinned, setPinned] = useState(false), [cursor, setCursor] = useState(.5);
  const linked = useContext(LinkedPlotCursor), shared = linked?.positions[xLabel];
  const pinned = linked ? shared !== undefined : localPinned;
  const cursorId = useId();
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(760);
  useEffect(() => { setPinned(false); setHover(null); setCursor(.5); }, [title]);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of series) { const bounds=waveMetadata(s.points);minX=Math.min(minX,bounds.minX);maxX=Math.max(maxX,bounds.maxX);minY=Math.min(minY,bounds.minY);maxY=Math.max(maxY,bounds.maxY); }
  const ready=Number.isFinite(minX)&&Number.isFinite(minY);
  useEffect(() => observeElementWidth(ref.current,width=>setWidth(Math.round(width))), [ready]);
  if(!ready)return <p>暂无有效数据</p>;
  const xmin = xDomain?.[0] ?? minX, xmax = xDomain?.[1] ?? (minX===maxX?minX+1:maxX);
  let ymin = yDomain?.[0] ?? minY, ymax = yDomain?.[1] ?? maxY;
  if (!yDomain) { const pad = Math.max((ymax - ymin) * .12, .01); ymin -= pad; ymax += pad; }
  const w = Math.max(280, Math.min(760, width)), l = 64, r = 20, top = 16, bottom = 43, h = square ? w - l - r + top + bottom : 228;
  const xx = (v: number) => l + (v - xmin) / Math.max(1e-12, xmax - xmin) * (w - l - r);
  const yy = (v: number) => h - bottom - (v - ymin) / Math.max(1e-12, ymax - ymin) * (h - top - bottom);
  const xt = xTicks ?? Array.from({ length: 5 }, (_, i) => xmin + (xmax - xmin) * i / 4);
  const yt = yTicks ?? Array.from({ length: 5 }, (_, i) => ymin + (ymax - ymin) * i / 4);
  const fmt = (v: number) => Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2);
  const position = pinned ? (shared === undefined ? cursor : Math.max(0,Math.min(1,(shared-xmin)/(xmax-xmin)))) : hover;
  const hoverValue = position === null ? null : xmin + position * (xmax - xmin);
  const pin = (next: boolean, at = position ?? .5) => { setCursor(at); setPinned(next); setHover(null); linked?.update(xLabel,next ? xmin+at*(xmax-xmin) : null); };
  const nearest = (points: WavePoint[]) => nearestWavePoint(points,hoverValue!);
  const readingY=(value:number|null)=>value===null?'缺失':(formatY||fmt)(value);
  const pointerPosition = (element: SVGSVGElement, clientX: number) => { const rect = element.getBoundingClientRect(); return Math.max(0, Math.min(1, ((clientX - rect.left) / rect.width * w - l) / (w - l - r))); };
  return <div className="plot-wrap" ref={ref}>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title} onPointerLeave={() => setHover(null)} onPointerMove={e => { if (!pinned && e.pointerType !== 'touch') setHover(pointerPosition(e.currentTarget, e.clientX)); }} onClick={e => pin(true,pointerPosition(e.currentTarget,e.clientX))}>
      <defs><clipPath id={`${cursorId}-clip`}><rect x={l - 3} y={top - 3} width={w - l - r + 6} height={h - top - bottom + 6}/></clipPath></defs>
      {xt.map(v => <g key={v}><line x1={xx(v)} x2={xx(v)} y1={top} y2={h - bottom} className="grid-line"/><text x={xx(v)} y={h - bottom + 20} textAnchor="middle">{formatX ? formatX(v) : fmt(v)}</text></g>)}
      {yt.map(v => <g key={v}><line x1={l} x2={w - r} y1={yy(v)} y2={yy(v)} className="grid-line"/><text x={l - 12} y={yy(v) + 4} textAnchor="end">{formatY ? formatY(v) : fmt(v)}</text></g>)}
      {measurementWindow&&<g clipPath={`url(#${cursorId}-clip)`} data-course-window="true"><rect x={xx(measurementWindow.start)} y={top} width={Math.max(0,xx(measurementWindow.stop)-xx(measurementWindow.start))} height={h-top-bottom} fill="var(--trace-primary)" opacity=".1"/>{[measurementWindow.start,measurementWindow.stop].map((v,i)=><line key={i} x1={xx(v)} x2={xx(v)} y1={top} y2={h-bottom} stroke="var(--trace-primary)" strokeDasharray="4 3"/>)}</g>}
      <g clipPath={`url(#${cursorId}-clip)`}>{series.map(s => <g key={s.label} data-trace={s.label} opacity={highlightedLabel && series.some(t=>t.label===highlightedLabel) && s.label!==highlightedLabel ? .22 : 1}><Trace trace={s} xmin={xmin} xmax={xmax} ymin={ymin} ymax={ymax} w={w} h={h}/></g>)}</g>
      {marker && marker.x >= xmin && marker.x <= xmax && <g className="principle-marker"><line x1={xx(marker.x)} x2={xx(marker.x)} y1={top} y2={h - bottom} stroke="var(--trace-blue)" strokeWidth="1.5" strokeDasharray="4 4"/><text x={Math.max(l + 4, Math.min(w - r - 4, xx(marker.x)))} y={top + 11} textAnchor={xx(marker.x) > w / 2 ? 'end' : 'start'}>{marker.label}</text></g>}
      <text x={(l + w - r) / 2} y={h - 3} textAnchor="middle">{xLabel}</text><text transform={`translate(14 ${(top + h - bottom) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
      {hoverValue !== null && <line x1={xx(hoverValue)} x2={xx(hoverValue)} y1={top} y2={h - bottom} stroke="var(--trace-reference)" strokeDasharray="3 4"/>}
    </svg>
    {!pinned && hoverValue !== null && <div className="plot-tooltip">近邻样本 · {series.filter(s => s.points.length).map(s => { const p = nearest(s.points); return `${s.label} (${(formatX || fmt)(p.x)}, ${readingY(p.y)})`; }).join(' / ')}</div>}
    <div className="plot-tools"><button aria-expanded={pinned} aria-controls={cursorId} onClick={() => pin(!pinned)}>{pinned ? '关闭读数游标' : '读数游标'}</button><span>{linked ? '同横轴曲线共享游标 · 方向键移动' : '点击曲线区域固定读数 · 展开后可用方向键移动'}</span></div>
    {pinned && hoverValue !== null && <div className="plot-cursor" id={cursorId}><label htmlFor={`${cursorId}-slider`}>游标位置<span>{xLabel} {(formatX || fmt)(hoverValue)}</span></label><input id={`${cursorId}-slider`} aria-label={`${title}读数游标`} type="range" min="0" max="1000" step="1" value={Math.round((position ?? .5) * 1000)} aria-valuetext={`${xLabel} ${(formatX || fmt)(hoverValue)}`} onChange={e => pin(true,Number(e.target.value) / 1000)}/><div className="plot-readings">{series.filter(s => s.points.length).map(s => { const p = nearest(s.points); return <span key={s.label}><b style={{ color: s.color }}>{s.label}</b> {readingY(p.y)} <small>（近邻 {xLabel} {(formatX || fmt)(p.x)}）</small></span>; })}</div></div>}
  </div>;
}
