import { useMemo } from 'react';
import type { Params } from '../models';
import { sramTransfer } from '../sram';
import { extractSnm } from '../sramSnm';
import { Plot } from './Plot';
import { useSessionState } from '../useSessionState';
export function SramSnm({params:p}:{params:Params}){
 const [read,setRead]=useSessionState('snm-read',true);
 const m=useMemo(()=>{const build=(read:boolean)=>{const points=Array.from({length:1201},(_,i)=>({x:p.vdd*i/1200,y:sramTransfer(p,p.vdd*i/1200,read)}));return{points,...extractSnm(points,p.vdd)};};return{hold:build(false),read:build(true)};},[p.vdd,p.pu,p.pd,p.pg]);
 const active=read?m.read:m.hold;
 return <section id="sram-snm" tabIndex={-1} className="panel snm-lab"><h2>保持 / 读 SNM · 从蝴蝶图提取正方形</h2><p>扫描同一单元的开环 VTC，与横纵交换后的曲线叠加；分别计算两个叶瓣可容纳的最大正方形，取较小边长。这里使用浏览器长沟道 DC 模型，横纵电压比例相等；不是下方 SPICE 本次运行的测量结果。</p><div className="button-row"><button aria-pressed={!read} onClick={()=>setRead(false)}>保持偏置</button><button aria-pressed={read} onClick={()=>setRead(true)}>读偏置</button></div>
 <Plot title="SRAM SNM 内接正方形" xLabel="节点输入 / V" yLabel="节点输出 / V" xDomain={[0,p.vdd]} yDomain={[0,p.vdd]} square series={[{label:'VTC',color:'var(--trace-primary)',points:active.points},{label:'镜像 VTC',color:'var(--trace-secondary)',points:active.points.map(p=>({x:p.y,y:p.x}))},...active.squares.map((s,i)=>({label:'叶瓣 '+(i+1)+' 内接正方形',color:'var(--trace-blue)',dashed:true,points:[{x:s.x,y:s.y},{x:s.x+s.size,y:s.y},{x:s.x+s.size,y:s.y+s.size},{x:s.x,y:s.y+s.size},{x:s.x,y:s.y}]}))]}/>
 <div className="metrics"><div><span>保持 SNM</span><strong>{(m.hold.snm*1000).toFixed(2)} mV</strong></div><div><span>读 SNM</span><strong>{(m.read.snm*1000).toFixed(2)} mV</strong></div></div><p>VTC / 横向搜索网格 { (active.gridV*1000).toFixed(3)} mV；正方形边长用二分搜索求解，结果仍受原始曲线和网格限制。读偏置固定 WL、BL、BLB=VDD，不是动态读脉冲峰值。没有两个稳定叶瓣时不能认证存储裕量；它也不代替写入与实际访问时序检查。</p></section>;
}
