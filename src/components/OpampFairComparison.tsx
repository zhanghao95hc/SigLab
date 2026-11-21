import type{Params}from'../models';
import type{MosDesign}from'../mosDesign';
import type{MosNumerics}from'../mosNumerics';
import type{MosStimulus}from'../mosStimulus';
import type{SpiceResult}from'../spiceTypes';
import type{AdcConfig}from'../opampWorkbench';
import{summarizeMos}from'../opampWorkbench';
import{requestMos,MosRequestError}from'../requestMos';
import{matchPowerDesign,validateFairPower}from'../fairPower';
import{useSessionState,useStoredSessionState}from'../useSessionState';
import{NumericParameter}from'./NumericParameter';
import{Plot}from'./Plot';
import{SpiceLog}from'./SpiceLog';
import{download}from'../storage';
type Matched={target:number;params:Params;design:MosDesign;stimulus:MosStimulus;numerics:MosNumerics;adc:AdcConfig;results:SpiceResult[]};
export function OpampFairComparison({params,design,stimulus,numerics,adc,disabled,onBusy,onLoad}:{params:Params;design:MosDesign;stimulus:MosStimulus;numerics:MosNumerics;adc:AdcConfig;disabled:boolean;onBusy:(v:boolean)=>void;onLoad:(r:SpiceResult,a:AdcConfig)=>void}){
 const[target,setTarget]=useStoredSessionState('fair-target','mos-fair-power-v1',.5,validateFairPower),[data,setData]=useSessionState<Matched|null>('fair-results',null),[running,setRunning]=useSessionState('fair-running',false),[message,setMessage]=useSessionState('fair-message',''),[log,setLog]=useSessionState<string|null>('fair-log',null);
 async function run(){const snapshot:Matched={target,params:{...params},design:{...design},stimulus:{...stimulus},numerics:{...numerics},adc:{...adc},results:[]};setRunning(true);onBusy(true);setMessage('先测量两套电路功耗，再分别缩放所有 W 并重新求解。');setLog(null);
  try{const settled=await Promise.allSettled([0,1].map(async mode=>{
   let d={...snapshot.design},r=await requestMos({...snapshot.params,mode},d,snapshot.stimulus,snapshot.numerics);
   for(let i=0;i<3;i++){const measured=3.3*r.op.idd*1000;if(Math.abs(measured/snapshot.target-1)<=.005)break;d=matchPowerDesign(d,measured,snapshot.target).design;r=await requestMos({...snapshot.params,mode},d,snapshot.stimulus,snapshot.numerics);}
   return r;
  }));const results=settled.filter(r=>r.status==='fulfilled').map(r=>(r as PromiseFulfilledResult<SpiceResult>).value);snapshot.results=results;if(results.length)setData(snapshot);const failure=settled.find(r=>r.status==='rejected');if(failure?.status==='rejected')throw failure.reason;setData(snapshot);setLog(results.map(r=>`[${r.params.mode?'Ahuja':'Miller'}]\n${r.log}`).join('\n'));setMessage(results.every(r=>Math.abs(3.3*r.op.idd*1000/snapshot.target-1)<=.01)?'两组实际静态功耗均匹配到目标的 ±1% 内。':'已完成，仍有功耗偏差；下表保留实际值，未宣布同功耗匹配通过。');
  }catch(e){setMessage('本次匹配未完成：'+(e as Error).message);setLog(e instanceof MosRequestError?e.log:null);}finally{setRunning(false);onBusy(false);}
 }
 const old=data&&(JSON.stringify(data.params)!==JSON.stringify(params)||JSON.stringify(data.design)!==JSON.stringify(design)||JSON.stringify(data.stimulus)!==JSON.stringify(stimulus)||JSON.stringify(data.numerics)!==JSON.stringify(numerics)||data.target!==target||JSON.stringify(data.adc)!==JSON.stringify(adc));
 return <section id="opamp-same-power" tabIndex={-1} className="measurement-section fair-power"><h3>相同总静态功耗 · Miller / Ahuja</h3><p>固定 Cc、CL、L、偏置电压及输入激励；分别缩放每套电路的全部 W，以实测 VDD·IDD 匹配同一目标。Ahuja 缓冲支路计入总电流。两套核心 gm、寄生和增益会随尺寸变化，表中同时核对工作区、速度和稳定性。</p><label>目标静态功耗 / mW<NumericParameter label="同功耗目标" value={target} min={.02} max={5} disabled={disabled||running} onValue={setTarget}/></label><button disabled={disabled||running} onClick={run}>{running?'匹配与复测中…':'运行同功耗补偿对比'}</button><p role="status">{message}</p>{old&&<p className="notice">下方是运行时完整配置快照；当前参数已变化。</p>}
 {data&&<><div className="table-scroll"><table aria-label="同总功耗 MOS 补偿对比"><thead><tr>{['补偿','实测 / 目标 mW','偏差','全饱和 / LHP','PM','交越 MHz','2%建立 μs','½LSB建立 μs','操作'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{data.results.map(r=>{const s=summarizeMos(r,data.adc),power=3.3*r.op.idd*1000;return<tr key={r.params.mode}><td>{r.params.mode?'Ahuja':'Miller'}</td><td>{power.toFixed(5)} / {data.target.toFixed(5)}</td><td>{(100*(power/data.target-1)).toFixed(3)}%</td><td>{s.saturated?'是':'否'} / {s.stable===null?'未确认':s.stable?'是':'否'}</td><td>{s.pm?.toFixed(2)??'未确认'}°</td><td>{s.unityMHz?.toFixed(3)??'未确认'}</td><td>{s.settling2Us?.toFixed(4)??'未确认'}</td><td>{s.dynamicUs?.toFixed(4)??'未确认'}</td><td><button disabled={disabled||running} onClick={()=>onLoad(r,data.adc)}>载入本次尺寸与结果</button></td></tr>;})}</tbody></table></div><Plot title="同总功耗补偿阶跃" xLabel="阶跃后时间 / μs" yLabel="输出增量 / mV" series={data.results.map(r=>({label:r.params.mode?'Ahuja':'Miller',color:r.params.mode?'var(--trace-secondary)':'var(--trace-primary)',points:r.transient.filter(x=>x[0]>=1e-6&&x[0]<=6e-6).map(x=>({x:(x[0]-1e-6)*1e6,y:(x[2]-r.transient[0][2])*1000}))}))}/><button onClick={()=>download('same-power-mos-comparison.json',JSON.stringify(data,null,2),'application/json')}>导出同功耗完整结果</button></>}
 {data?.results.some(r=>{const m=summarizeMos(r,data.adc);return m.pm!==null&&m.pm<45||m.stable===false||!m.saturated;})&&<p className="notice">本次有电路未达到 45° 相位裕度、全饱和或稳定极点条件；相同功耗已匹配，也需要继续调整补偿与尺寸。</p>}<p className="plot-note">最多三轮按实测功耗修正，尺寸超界会保留诊断；匹配失败不以夹紧尺寸伪装通过。工作点不饱和、极点不稳定或建立未确认时，功耗相等也不能判为设计合格。ADC 测量沿用当前条件，原始波形、ADC 条件与两组尺寸保存在导出中。</p><SpiceLog lesson="same-power" at={data?.results[0]?.at??''} log={log} busy={running} failed={message.startsWith('本次匹配未完成')} stale={Boolean(old)}/>
 </section>;
}
