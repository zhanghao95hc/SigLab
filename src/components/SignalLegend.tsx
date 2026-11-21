import type { Series } from './Plot';

export const sramSignalColors: Record<string,string> = { Q:'var(--signal-q)', QB:'var(--signal-qb)', BL:'var(--signal-bl)', BLB:'var(--signal-blb)', WL:'var(--signal-wl)' };

export function SignalLegend({series,highlight,onHighlight}:{series:Series[];highlight:string;onHighlight:(label:string)=>void}){
  return <div className="legend signal-legend" role="group" aria-label="信号联动高亮">{series.map(s=>sramSignalColors[s.label]
    ? <button key={s.label} aria-label={`高亮信号 ${s.label}`} aria-pressed={highlight===s.label} onClick={()=>onHighlight(highlight===s.label?'':s.label)}><i style={{borderColor:s.color,borderTopStyle:s.dashed?'dashed':'solid'}}/>{s.label}</button>
    : <span key={s.label}><i style={{borderColor:s.color,borderTopStyle:s.dashed?'dashed':'solid'}}/>{s.label}</span>)}{highlight&&<button className="text-button" onClick={()=>onHighlight('')}>显示全部信号</button>}</div>;
}
