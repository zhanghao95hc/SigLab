import type { ComponentProps } from 'react';
import { Plot } from './Plot';
/** Keep long density units horizontal and show trace names before the reader uses a cursor. */
export function PerformancePlot(props:ComponentProps<typeof Plot>){
 return <div className="performance-plot"><header><h4>{props.title}</h4><span>{props.yLabel}</span></header><div className="perf-plot-legend">{props.series.filter(s=>s.points.length).map(s=><span key={s.label}><i style={{background:s.color}}/>{s.label}</span>)}</div><Plot {...props} yLabel=""/></div>;
}
