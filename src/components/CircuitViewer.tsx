import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Hand, Maximize2, MousePointer2, ZoomIn, ZoomOut } from 'lucide-react';
import { Dialog } from './Dialogs';
import '../circuit-viewer.css';

/** A fitted view of the existing interactive SVG, without changing its circuit or bindings. */
export function CircuitViewer({ title, onClose, children, controls, caption }: {
  title: string; onClose: () => void; children: ReactNode; controls?: ReactNode; caption?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [size, setSize] = useState({ width: 900, height: 600, aspect: 1.5 });
  const [zoom, setZoom] = useState(1), [pan, setPan] = useState(false);
  useLayoutEffect(() => {
    const update = () => {
      const svg = sheet.current?.querySelector<SVGSVGElement>('svg:not(.lucide)'), box = svg?.viewBox.baseVal;
      const next = { width: Math.max(160, (stage.current?.clientWidth ?? 900) - 48), height: Math.max(100, (stage.current?.clientHeight ?? 600) - 48), aspect: box && box.width > 0 && box.height > 0 ? box.width / box.height : 1.5 };
      setSize(old => old.width === next.width && old.height === next.height && old.aspect === next.aspect ? old : next);
    };
    update();
    const observer = new ResizeObserver(update);
    if (stage.current) observer.observe(stage.current);
    // Mode changes can replace the SVG while retaining the same outer dimensions.
    const mutations = new MutationObserver(update);
    if (sheet.current) mutations.observe(sheet.current, { childList: true, subtree: true, attributes: true, attributeFilter: ['viewBox'] });
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, []);
  const width = Math.min(size.width, size.height * size.aspect) * zoom;
  const scale = (factor: number) => setZoom(v => Math.max(.5, Math.min(4, Math.round(v * factor * 100) / 100)));
  function fit() { setZoom(1); stage.current?.scrollTo({ left: 0, top: 0 }); }
  return <Dialog wide className="circuit-dialog" title={title} onClose={onClose}>
    <div className="circuit-viewer">
      {controls && <div className="circuit-viewer-controls">{controls}</div>}
      <div className="circuit-viewer-toolbar" role="group" aria-label="图纸视图控制">
        <div className="circuit-viewer-tools"><button aria-pressed={!pan} onClick={() => setPan(false)}><MousePointer2 size={16}/>选取器件</button><button aria-pressed={pan} onClick={() => setPan(true)}><Hand size={16}/>平移图纸</button></div>
        <div className="circuit-viewer-tools"><button aria-label="缩小电路图" disabled={zoom <= .5} onClick={() => scale(.8)}><ZoomOut size={17}/></button><output aria-label="电路图缩放比例">{Math.round(zoom * 100)}%</output><button aria-label="放大电路图比例" disabled={zoom >= 4} onClick={() => scale(1.25)}><ZoomIn size={17}/></button><button onClick={fit}><Maximize2 size={16}/>完整适配</button></div>
      </div>
      <div ref={stage} className={`circuit-viewer-stage ${pan ? 'is-panning' : ''}`} role="region" aria-label="可缩放电路图纸" tabIndex={0}
        onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === '+' || e.key === '=') { e.preventDefault(); scale(1.25); } else if (e.key === '-') { e.preventDefault(); scale(.8); } else if (e.key === '0') { e.preventDefault(); fit(); } }}
        onPointerDownCapture={e => { if (e.button !== 1 && !(pan && e.button === 0)) return; e.preventDefault(); e.stopPropagation(); drag.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => { if (!drag.current) return; const d = drag.current; e.currentTarget.scrollLeft = d.left + d.x - e.clientX; e.currentTarget.scrollTop = d.top + d.y - e.clientY; }}
        onPointerUp={e => { drag.current = null; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }} onPointerCancel={() => { drag.current = null; }}
        onClickCapture={e => { if (pan) { e.preventDefault(); e.stopPropagation(); } }}>
        <div ref={sheet} className="circuit-viewer-sheet" style={{ width }}>{children}</div>
      </div>
      <div className="circuit-viewer-hint">100% 为完整适配 · 放大后可平移或滚动 · 图纸聚焦时按 + / − 缩放，0 复位</div>
      {caption && <div className="circuit-viewer-caption">{caption}</div>}
    </div>
  </Dialog>;
}
