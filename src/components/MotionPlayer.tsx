import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { MotionDemo } from '../motionModels';
import { motionSample } from '../motionModels';
import { MotionScene } from './MotionScene';

function prepareTraces(demo: MotionDemo) {
  const scales = new Map<string, { low: number; high: number; count: number }>();
  for (const s of demo.traces) {
    const range = scales.get(s.unit) || { low: Infinity, high: -Infinity, count: 0 };
    for (const p of s.points) { range.low = Math.min(range.low, p.y); range.high = Math.max(range.high, p.y); }
    range.count++; scales.set(s.unit, range);
  }
  return demo.traces.map((s, i) => {
    const scale = scales.get(s.unit)!;
    let { low, high } = scale;
    const margin = high === low ? Math.max(.01, Math.abs(high) * .2) : (high - low) * .12;
    low -= margin; high += margin;
    const y = (v: number) => 28 + i * 64 + 44 * (1 - (v - low) / (high - low));
    const path = s.points.map((p, k) => `${k ? 'L' : 'M'}${(118 + p.x / demo.end * 640).toFixed(2)},${y(p.y).toFixed(2)}`).join(' ');
    return { ...s, path, y, low: scale.low, high: scale.high, shared: scale.count > 1 };
  });
}
type Prepared = ReturnType<typeof prepareTraces>;
const StaticWaves = memo(function StaticWaves({ traces, clip }: { traces: Prepared; clip: string }) {
  const number = (v: number) => Math.abs(v) >= 1000 || Math.abs(v) > 0 && Math.abs(v) < .01 ? v.toExponential(1) : v.toFixed(2);
  return <>{traces.map((s, i) => <g key={s.label}><path d={`M118,${76 + i * 64} H758`} stroke="var(--line)" fill="none"/><text x={5} y={40 + i * 64} fill={s.color}>{s.label}</text><text x={5} y={55 + i * 64} fill="var(--muted)">{number(s.low)}～{number(s.high)} {s.unit}</text><text x={5} y={69 + i * 64} fill="var(--muted)">{s.shared ? '同单位同尺度' : '独立纵轴'}</text><path d={s.path} stroke={s.color} strokeWidth={1.4} opacity={.16} fill="none"/><path d={s.path} stroke={s.color} strokeWidth={2} fill="none" clipPath={`url(#${clip})`}/></g>)}</>;
});
export function MotionPlayer({ demo }: { demo: MotionDemo }) {
  const [x, setX] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), [loop, setLoop] = useState(false), [notice, setNotice] = useState('');
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ref = useRef<HTMLElement>(null), xRef = useRef(0), clip = useId().replace(/:/g, ''), height = 40 + demo.traces.length * 64;
  const traces = useMemo(() => prepareTraces(demo), [demo]);
  const frame = demo.frame(x), progress = x / demo.end, currentStop = demo.stops.reduce((last, v, i) => v.at <= x + 1e-9 ? i : last, 0);
  function seek(t: number) { setPlaying(false); xRef.current = Math.max(0, Math.min(demo.end, t)); setX(xRef.current); setNotice(''); }
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { setReduce(media.matches); if (media.matches) { setPlaying(false); setNotice('系统已启用减少动态效果；可继续单步或拖动。'); } };
    media.addEventListener('change', change); return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const pause = (reason: string) => { if (playing) { setPlaying(false); setNotice(reason); } };
    const visibility = () => { if (document.hidden) pause('页面已进入后台，动画已暂停。'); };
    const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) pause('动画已离开视野，播放已暂停。'); });
    if (ref.current) observer.observe(ref.current);
    document.addEventListener('visibilitychange', visibility);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', visibility); };
  }, [playing]);
  useEffect(() => {
    if (!playing || reduce) return;
    let raf = 0, last = 0, shown = 0;
    const animate = (now: number) => {
      if (!last) last = now;
      const next = xRef.current + Math.min(100, now - last) / 16000 * demo.end * speed;
      last = now;
      if (next >= demo.end && !loop) { xRef.current = demo.end; setX(demo.end); setPlaying(false); return; }
      xRef.current = next >= demo.end ? next % demo.end : next;
      if (now - shown >= 33) { setX(xRef.current); shown = now; }
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, loop, reduce, demo]);
  function toggle() { setNotice(''); if (!playing && xRef.current >= demo.end) { xRef.current = 0; setX(0); } setPlaying(v => !v); }
  const next = demo.stops.find(v => v.at > x + 1e-8), previous = demo.stops.filter(v => v.at < x - 1e-8).at(-1);
  return <section ref={ref} className="motion-player" tabIndex={-1} aria-label={demo.title} data-motion-id={demo.id} data-motion-x={x} data-playing={playing}>
    <div className="motion-heading"><span className="motion-led"/><h3>{demo.title}</h3><span className="motion-tag">过程动画</span></div>
    <p className="motion-description">{demo.description}</p>
    <div className="motion-transport" role="group" aria-label="动画播放控制">
      <button className="primary" disabled={reduce} onClick={toggle} aria-label={playing ? '暂停过程动画' : x === demo.end ? '重播过程动画' : '播放过程动画'}>{playing ? <Pause size={15}/> : <Play size={15}/>} {playing ? '暂停' : x === demo.end ? '重播' : '播放'}</button>
      <button disabled={!previous} onClick={() => previous && seek(previous.at)} aria-label="动画上一阶段"><SkipBack size={15}/><span>上一阶段</span></button>
      <button disabled={!next} onClick={() => next && seek(next.at)} aria-label="动画下一阶段"><SkipForward size={15}/><span>下一阶段</span></button>
      <button onClick={() => seek(0)} aria-label="动画回到起点"><RotateCcw size={15}/></button>
      <label>速度<select aria-label="动画播放速度" value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[.5, 1, 2].map(v => <option key={v} value={v}>{v}×</option>)}</select></label>
      <label><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)}/>循环</label>
    </div>
    <div className="motion-scrubber"><label><span>{demo.axis}</span><output>{x.toFixed(3)} {demo.unit}<small> / {demo.end.toFixed(3)} {demo.unit}</small></output><input aria-label="动画时间进度" type="range" min={0} max={1000} step={1} value={Math.round(progress * 1000)} aria-valuetext={`${demo.axis} ${x.toFixed(3)} ${demo.unit}，${frame.headline}`} onChange={e => seek(Number(e.target.value) / 1000 * demo.end)}/></label></div>
    <div className="motion-stage"><span>{String(currentStop + 1).padStart(2, '0')}</span><strong>{frame.headline}</strong></div>
    {frame.bits && <div className="motion-bits" aria-label="动画寄存器位值">{frame.bits.map((v, i) => <span key={i} className={(frame.bit === 7 - i ? 'current ' : '') + (v !== '·' ? 'resolved' : '')}><small>b{7 - i}</small>{v}</span>)}</div>}
    <MotionScene demo={demo} frame={frame} progress={progress}/>
    <div className="motion-values">{frame.values.map(v => <div key={v.label}><span>{v.label}</span><output>{v.value}</output></div>)}</div>
    <p className="motion-explanation">{frame.detail}</p>
    <div className="motion-wave-scroll" role="region" aria-label="动画同步波形，可横向查看" tabIndex={0}><svg viewBox={`0 0 800 ${height}`} role="img" aria-label={demo.title + '同步波形'}>
      <defs><clipPath id={clip}><rect x={117} y={0} width={1 + 640 * progress} height={height}/></clipPath></defs><StaticWaves traces={traces} clip={clip}/>
      <path d={`M${118 + 640 * progress},15 V${height - 22}`} stroke="var(--text)" strokeWidth={1} strokeDasharray="3 4"/>
      {traces.map(s => <circle key={s.label} cx={118 + 640 * progress} cy={s.y(motionSample(s.points, x))} r={3.5} fill={s.color}/>)}
      {[0, .25, .5, .75, 1].map(v => <text key={v} x={118 + 640 * v} y={height - 5} fill="var(--muted)" textAnchor="middle">{(demo.end * v).toFixed(2)}{demo.unit}</text>)}
    </svg></div>
    <details className="motion-milestones"><summary>跳到关键阶段 · {demo.stops.length} 个停靠点</summary><div role="group" aria-label="动画关键阶段">{demo.stops.map((s, i) => <button key={s.at} aria-pressed={i === currentStop} className={i === currentStop ? 'active' : ''} onClick={() => seek(s.at)}>{s.label}</button>)}</div></details>
    <p className="motion-scope">{demo.scope} 光点表示信号或控制路径；播放速度为教学演示速度；同单位波形采用同一尺度，异单位采用独立纵轴，淡线是完整参考轨迹。</p>
    <label className="motion-reduce"><input type="checkbox" checked={reduce} onChange={e => { setReduce(e.target.checked); setPlaying(false); }}/>减少动态效果{reduce && <span> · 使用单步或时间拖动；取消后可播放</span>}</label>
    {notice && <p className="motion-notice" role="status">{notice}</p>}
  </section>;
}
