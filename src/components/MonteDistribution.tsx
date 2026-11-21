import { empiricalCdf, histogram } from '../monteCarlo';
import { formatMosValue as fmt } from '../schematicMos';
import '../monte-carlo.css';

const pct = (value: number) => (value*100).toFixed(1)+'%';
export function DistributionPlots({values,label,unit,baseline,formatTick=fmt}:{values:number[];baseline?:number[];label:string;unit:string;formatTick?:(value:number)=>string}){
 const bins=histogram(values),cdf=empiricalCdf(values);if(!bins.length)return <p>尚无有效测量。不会把无零交点、求解失败或未完成样本补为零。</p>;
 const min=bins[0].low,max=bins.at(-1)!.high,l=68,r=490,t=24,b=210,x=(v:number)=>l+(v-min)/(max-min)*(r-l),peak=Math.max(...bins.map(v=>v.count));
 const initial=baseline?.length?empiricalCdf(baseline):[];
 const cdfPath=(points:typeof cdf)=>'M'+l+','+b+' '+points.map(v=>'H'+x(v.x)+' V'+(b-v.p*(b-t))).join(' ')+' H'+r;
 const axes=(cdf=false)=><>{[0,.25,.5,.75,1].map(f=><g key={f}><line className="grid-line" x1={l} x2={r} y1={b-f*(b-t)} y2={b-f*(b-t)}/><text x={l-10} y={b-f*(b-t)+4} textAnchor="end">{cdf?pct(f):Number((f*peak).toFixed(1))}</text></g>)}{[0,.5,1].map(f=><text key={f} x={l+f*(r-l)} y={b+22} textAnchor="middle">{formatTick(min+f*(max-min))}</text>)}<text x={(l+r)/2} y="258" textAnchor="middle">{label} / {unit||'SI'}</text></>;
 return <div className="mc-plot-grid"><div className="plot-wrap"><strong>直方图 · {values.length} 个有效样本</strong><svg role="img" aria-label="蒙特卡洛直方图" viewBox="0 0 520 270">{axes()}{bins.map((v,i)=><rect key={i} data-mc-bin={v.count} x={x(v.low)+1} y={b-v.count/peak*(b-t)} width={Math.max(1,x(v.high)-x(v.low)-2)} height={v.count/peak*(b-t)} fill="#67d8cd"><title>{fmt(v.low,unit)} ～ {fmt(v.high,unit)}：{v.count}</title></rect>)}</svg></div><div className="plot-wrap"><strong>经验累积分布 · P(X ≤ x)</strong>{initial.length>0&&<small>实线为所选轮次，虚线为初筛（{initial.length} 个有效样本）</small>}<svg role="img" aria-label="蒙特卡洛经验 CDF" viewBox="0 0 520 270">{axes(true)}<path d={cdfPath(cdf)} stroke="#e8b66f" strokeWidth="2" fill="none"/>{initial.length>0&&<path data-cdf-baseline={initial.length} d={cdfPath(initial)} stroke="#78d9d1" strokeDasharray="5 4" strokeWidth="2" fill="none"/>}{cdf.map((v,i)=><circle key={i} cx={x(v.x)} cy={b-v.p*(b-t)} r="2" fill="#e8b66f"/>)}</svg></div></div>;
}
