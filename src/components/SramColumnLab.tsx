import { CourseMosResults } from './CourseMosResults';
import { useMemo } from 'react';
import { columnDefaults,validateColumn,makeColumnNetlist } from '../sramColumn';
import type { ColumnConfig,ColumnResult } from '../sramColumn';
import type { SpiceConnection } from '../spiceConnection';
import { useStoredSessionState,useSessionState } from '../useSessionState';
import { postSimulation,SimulationRequestError } from '../simulationRequest';
import { NumericParameter } from './NumericParameter';
import { Plot } from './Plot';
import { LinkedPlots } from './LinkedPlots';
import { SpiceLog } from './SpiceLog';
import { download } from '../storage';
import { SramSchematic } from './SramSchematic';
import { SramPeripheralSchematic } from './SramPeripheralSchematic';
import { peripheralDefaults } from '../sramPeripheral';
import { defaults } from '../models';
const fields:[keyof ColumnConfig,string,number,number][]=[['vdd','供电 / V',1,2],['bitlineFf','每根位线电容 / fF',20,1000],['pg','访问管 W / μm',.3,4],['pd','下拉管 W / μm',.5,6],['pu','上拉管 W / μm',.3,3],['driverW','外围基础 W / μm',.5,12],['saeDelayNs','WL 开启到 SAE / ns',0,2],['senseOffsetMv','感测左管阈值增量 / mV',-50,50]];
export function SramColumnLab({connection}:{connection:SpiceConnection}){
 const[c,setC]=useStoredSessionState('@sram-column','sram-column-v1',columnDefaults,validateColumn),[result,setResult]=useSessionState<ColumnResult|null>('sram-column-result',null),[busy,setBusy]=useSessionState('sram-column-busy',false),[error,setError]=useSessionState('sram-column-error',''),[log,setLog]=useSessionState<string|null>('sram-column-log',null);
 const netlist=useMemo(()=>makeColumnNetlist(c),[c]),stale=result!==null&&JSON.stringify(result.config)!==JSON.stringify(c);
 const run=async()=>{setBusy(true);setError('');try{const data=await postSimulation<ColumnResult>('/api/sram-column',{config:c});setResult(data);setLog(data.log);}catch(e){setError((e as Error).message);setLog(e instanceof SimulationRequestError?e.log:null);}finally{setBusy(false);}};
 return <section className="panel sram-column-lab" id="sram-column" aria-label="SRAM 完整列联合仿真"><h2>完整 MOS 列 · 预充 → 单元 → 感测 / 写驱动</h2><p>26 个 MOS：6T 单元、3 管预充均衡、8 管三态写驱动、9 管感测锁存器。BL/BLB 不再由独立感测输入源钳位；感测输入栅直接接到单元位线，显式位线电容与重叠电容会参与求解。</p>
 <div className="column-path"><span>PREb → 3 MOS 预充</span><span>BL / BLB ↔ 6T 单元 ← WL</span><span>BL / BLB → 9 MOS 感测 ← SAE</span><span>D / DB → 8 MOS 写驱动 → BL / BLB</span></div>
 <div className="button-row"><label>操作<select aria-label="联合列操作" value={c.operation} disabled={busy} onChange={e=>setC(p=>({...p,operation:e.target.value as ColumnConfig['operation']}))}><option value="read">保持数据后读取</option><option value="write-read">写入后再次读取</option></select></label>{(['initial','data']as const).map(key=><label key={key}>{key==='initial'?'初始单元':'写入数据'}<select aria-label={'联合列'+key} value={c[key]} disabled={busy} onChange={e=>setC(p=>({...p,[key]:Number(e.target.value)}))}><option value={0}>0</option><option value={1}>1</option></select></label>)}</div>
 <div className="deep-controls">{fields.map(([key,label,min,max])=><label key={key}>{label}<NumericParameter label={'联合列'+label} value={Number(c[key])} min={min} max={max} disabled={busy} onValue={v=>setC(p=>({...p,[key]:v}))}/></label>)}</div>
 <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'} onClick={run}>{busy?'联合列仿真中…':'运行完整 SRAM 列 SPICE'}</button><button onClick={()=>download('sram-column.cir',netlist,'text/plain')}>下载联合列网表</button><button disabled={busy} onClick={()=>setC({...columnDefaults})}>恢复联合列默认值</button></div>
 <p>读模式：0～0.8 ns 预充，1 ns 开启 WL。写后读：0.7 ns 开启写驱动，1～3 ns 写字线，3.2 ns 关闭写驱动，3.5～4.8 ns 再预充，5 ns 开启读字线；SAE 相对读 WL 延迟由上方设置。</p>
 {error&&<p role="alert" className="error-message">{error}</p>}{stale&&<p className="notice">当前配置已改变，下方保留原运行快照。</p>}
 {result&&<><p className={result.passed?'success-line':'notice'}>本次结果：期望 {result.expected}，最终单元 {result.stored??'未确认'}，感测读出 {result.readBit??'未决'} · 截止 {result.deadlineNs.toFixed(2)} ns · SAE 起点位线差 {result.bitlineAtSenseMv.toFixed(3)} mV · 步长细化最大节点差 {result.refinementMv.toFixed(3)} mV。</p><LinkedPlots>
 <Plot title="联合列存储节点与位线" xLabel="时间 / ns" yLabel="电压 / V" series={['Q','QB','BL','BLB'].map((label,i)=>({label,color:['var(--trace-primary)','var(--trace-secondary)','var(--trace-blue)','var(--trace-violet)'][i],points:result.waveform.map(r=>({x:r[0],y:r[i+1]}))}))}/>
 <Plot title="联合列感测输出与控制" xLabel="时间 / ns" yLabel="电压 / V" series={['SA','SAB','WL','SAE','PREb','WE'].map((label,i)=>({label,color:['var(--trace-primary)','var(--trace-secondary)','var(--trace-blue)','var(--trace-violet)','var(--trace-reference)','var(--trace-reference)'][i],dashed:i>=2,points:result.waveform.map(r=>({x:r[0],y:r[i+5]}))}))}/></LinkedPlots><button onClick={()=>download('sram-column-result.json',JSON.stringify(result,null,2),'application/json')}>导出联合列结果与日志</button></>}
 <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog lesson="sram-column" log={log} at={result?.at??''} busy={busy} failed={Boolean(error)} stale={stale}/>
 <details><summary>查看各 MOS 模块与公共端子</summary><p>下面沿用各模块的器件符号。联合网表中：单元访问端、预充输出和写驱动输出统一命名 bl/blb；感测器的 in1/in2 对应 bl/blb，输出 a/b 对应 sa/sab。所有体端按 NMOS→VSS、PMOS→VDD 连接。</p><SramSchematic inspection={{endpoint:'/api/sram-column',payload:{config:c},netlist,aliases:{MPB:'MPQB',MNB:'MNQB'}}} wordlineHigh={result&&!stale?result.waveform.at(-1)![7]>c.vdd/2:undefined} params={{...defaults.sram,mode:c.operation==='read'?1:2,initial:c.initial,data:c.data,vdd:c.vdd,pg:c.pg,pd:c.pd,pu:c.pu}} selected="" onSelect={()=>{}}/>{(['precharge','write','sense']as const).map(bench=><SramPeripheralSchematic key={bench} inspection={{endpoint:'/api/sram-column',payload:{config:c},netlist,aliases:bench==='sense'?{MPA:'MSPA',MPB:'MSPB',MNA:'MSNA',MNB:'MSNB',MINA:'MSIA',MINB:'MSIB',MTAIL:'MST',MRSA:'MSRA',MRSB:'MSRB'}:{}}} config={{...peripheralDefaults,bench,vdd:c.vdd,width:c.driverW}}/>)}</details>
 <details><summary>完整列的验证范围</summary><p>使用教学 LEVEL 1 和显式节点/位线电容；包含简化几何重叠电容，未加入真实布局寄生、译码、列复用、半选、噪声或随机失配。感测判决在 SAE 起点后 0.5 ns 检查 0.2/0.8 VDD 门限。两档步长仅检查本模型的数值敏感性，脉冲边沿与控制互补仍由理想源产生。26 管组合不代表已完成存储器宏设计。</p></details>
 </section>;
}
