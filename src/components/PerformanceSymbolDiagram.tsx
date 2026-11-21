import { useId, useMemo, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { circuitConnections, newDevice, parseEngineering } from '../schematic';
import type { Device, DeviceKind, Schematic } from '../schematic';
import { formatMosValue } from '../schematicMos';
import { DeviceSymbol } from './SchematicDeviceSymbol';
import '../performance-symbol.css';

type DrawingDevice={device:Device;nodes:Record<string,string>};
type Drawing={get:(id:string)=>DrawingDevice|undefined;focus:string[];loop?:'common'|'differential';scan?:string;noiseSource?:string};
const ground='0', upper=228, lower=374, mid=(upper+lower)/2;
const prefix=(net:string)=>net==='0'?'0':net.toUpperCase();
function reading(v:string,unit:string){try{return formatMosValue(parseEngineering(v),unit);}catch{return v+' '+unit;}}
function partValue(d:Device){
 const v=d.values,u=d.kind==='I'?'A':'V';
 if(d.kind==='R'||d.kind==='C')return reading(v.value,d.kind==='R'?'Ω':'F');
 if(d.kind==='S')return 'Ron '+reading(v.ron,'Ω');
 if(v.wave==='PULSE')return reading(v.low,u)+' → '+reading(v.high,u);
 if(v.wave==='SIN')return 'A '+reading(v.amplitude,u)+' · '+reading(v.frequency,'Hz');
 return 'DC '+reading(v.dc,u)+' · AC '+(v.ac||'0');
}
function Wire({d,active=false}:{d:string;active?:boolean}){return <path className={active?'psym-wire psym-active':'psym-wire'} d={d}/>;}
function Dot({x,y}:{x:number;y:number}){return <circle className="psym-node" cx={x} cy={y} r="3.4"/>;}
function Ground({x,y}:{x:number;y:number}){return <path className="psym-wire" d={`M${x} ${y}v6m-9 0h18m-14 4h10m-7 4h4`}/>;}
function Net({x,y,name,anchor='middle',active=false}:{x:number;y:number;name:string;anchor?:'start'|'middle'|'end';active?:boolean}){
 return <text className={active?'psym-net psym-active':'psym-net'} x={x} y={y} textAnchor={anchor}>{prefix(name)}</text>;
}
function Part({entry,x,y,rotation=0,active=false,label='above',size=.6,suffix=''}:{entry:DrawingDevice;x:number;y:number;rotation?:number;active?:boolean;label?:'above'|'below'|'right'|'left'|'caption'|'none';size?:number;suffix?:string}){
 const side=label==='right'||label==='left',dir=label==='left'?-1:1,tx=x+(side?dir*32:0),ty=y+(side?-4:label==='above'?-32:label==='caption'?56:34);
 const value=partValue(entry.device),lines=label==='caption'&&value.startsWith('DC ')?value.split(' · '):[value];
 return <g data-symbol-device={entry.device.id} data-pin-p={entry.nodes.p} data-pin-n={entry.nodes.n} className={active?'psym-part psym-active':'psym-part'}>
  <title>{entry.device.id}: {prefix(entry.nodes.p)} → {prefix(entry.nodes.n)}; {value}{suffix?' · '+suffix:''}</title>
  <g transform={`translate(${x} ${y}) scale(${size})`}><DeviceSymbol device={{...entry.device,rotation,mirror:false}}/></g>
  {label!=='none'&&<><text x={tx} y={ty} textAnchor={side?(dir>0?'start':'end'):'middle'} className="psym-ref">{entry.device.id}{suffix?' · '+suffix:''}</text>
  <text x={tx} y={ty+15} textAnchor={side?(dir>0?'start':'end'):'middle'} className="psym-value">{lines.map((line,i)=><tspan key={line} x={tx} dy={i?14:0}>{line}</tspan>)}</text></>}
 </g>;
}
function Supply({entry,x,y,active=false}:{entry:DrawingDevice;x:number;y:number;active?:boolean}){
 return <g>
  <Wire d={`M${x} ${y-28}v4m0 48v4`} active={active}/>
  <Net x={x} y={y-35} name={entry.nodes.p} active={active}/>
  {entry.nodes.n===ground?<Ground x={x} y={y+28}/>:<Net x={x} y={y+43} name={entry.nodes.n}/>}
  <Part entry={entry} x={x} y={y} active={active} label="caption"/>
 </g>;
}
function Ota({inputP,inputN,low,split,focus}:{inputP:string;inputN:string;low:string;split:boolean;focus:string[]}){
 return <g data-module-symbol="U1">
  <path className="psym-ota" d="M420 170L661 301L420 432Z"/>
  <Wire d="M390 228H420M390 374H420M571 252H677V228H700M571 350H677V374H700"/>
  <text className="psym-sign" x="431" y="233">+</text><text className="psym-sign" x="431" y="380">−</text>
  <text className="psym-sign" x="563" y="264">+</text><text className="psym-sign" x="563" y="346">−</text>
  <text className="psym-ota-title" x="465" y="295">U1 · 全差分 OTA</text>
  <text className="psym-ota-sub" x="465" y="316">{split?'折叠共源共栅核心':'折叠共源共栅 + CMFB'}</text>
  <Wire d="M472 198V157" active={focus.includes('VDD')}/><Wire d="M472 404V450" active={focus.includes('VSS')}/><Wire d="M540 235V182"/>
  <Net x={472} y={150} name="VDD" active={focus.includes('VDD')}/><Net x={540} y={175} name={split?'VBN':'CMREF'}/>
  {low===ground?<Ground x={472} y={450}/>:<Net x={472} y={468} name={low} active={focus.includes('VSS')}/>}
  <Net x={402} y={upper-11} name={inputP}/><Net x={402} y={lower-11} name={inputN}/>
 </g>;
}
function CircuitDrawing({get,focus,loop,scan,noiseSource}:Drawing){
 const is=(id:string)=>focus.includes(id),closed=!!get('RFP'),floating=get('VOS')??get('VDRV'),common=get('VICM')??get('VDRVCM');
 const sample=!!get('SAMPP'),kick=!!get('IPERTP')&&!loop,split=loop==='common'||is('VCMREF')||is('RSP');
 const low=get('VSS')?'VSS':ground,inputP=get('VIMONP')?.nodes.n??'VIP',inputN=get('VIMONN')?.nodes.n??'VIN';
 const rows=[{y:upper,leg:'P',sense:'P',inner:'VIP',out:'OUTP'},{y:lower,leg:'N',sense:'M',inner:'VIN',out:'OUTN'}] as const;
 const height=split?842:loop?754:sample?628:closed||floating?552:490;
 const supplyIds=['VDD','VSS','VCMREF'];
 const inputDrop=(id:string,x:number,y:number)=>{
  const entry=get(id);return entry&&<g key={id}><Wire d={`M${x} ${y}v16`} active={is(id)}/><Part entry={entry} x={x} y={y+40} active={is(id)} label="right"/><Ground x={x} y={y+64}/></g>;
 };
 return <svg className="perf-symbol-svg" viewBox={`0 0 1120 ${height}`} role="img" aria-label="全差分运放模块级仿真原理图">
  <title>全差分运放模块级仿真原理图</title>
  <text className="psym-section" x="26" y="28">01  激励与输入</text>
  <text className="psym-section" x="443" y="28">02  被测运放</text>
  <text className="psym-section" x="791" y="28">03  电源与输出测量</text>
  {supplyIds.map((id,i)=>{const d=get(id);return d&&<Supply key={id} entry={d} x={820+i*108} y={108} active={is(id)}/>;})}
  <Ota inputP={inputP} inputN={inputN} low={low} split={split} focus={focus}/>
  {floating&&common&&<>
   <Wire d={`M76 ${upper}V476`} active={is(common.device.id)}/>
   <Net x={87} y={mid+4} anchor="start" name={common.nodes.p} active={is(common.device.id)}/>
   <Part entry={common} x={76} y={500} active={is(common.device.id)} label="right"/>
   <Ground x={76} y={524}/>
   <Wire d={`M228 ${upper}V${mid-24}m0 48V${lower}`} active={is(floating.device.id)}/>
   <Part entry={floating} x={228} y={mid} active={is(floating.device.id)} label="right" suffix={noiseSource===floating.device.id?'噪声参考':scan===floating.device.id?'扫描':''}/>
   {rows.map(({y,leg,inner,sense})=>{
    const bias=get(closed?'RD'+sense:'RBI'+leg)!,series=get(closed?'RIN'+sense:'VIMON'+leg);
    return <g key={leg}>
     <Wire d={`M76 ${y}H132m48 0H${series?298:390}`}/>
     <Part entry={bias} x={156} y={y} rotation={90} active={is(bias.device.id)} label={leg==='P'?'above':'below'}/>
     <Dot x={228} y={y}/>{leg==='N'&&<Dot x={76} y={y}/>}
     {series&&<><Wire d={`M346 ${y}H390`}/><Part entry={series} x={322} y={y} rotation={270} active={is(series.device.id)} label={leg==='P'?'above':'below'}/><Net x={240} y={y-12} name={closed?floating.nodes[leg==='P'?'p':'n']:inner}/></>}
    </g>;
   })}
  </>}
  {!floating&&closed&&rows.map(({y,sense})=>{
   const resistor=get('RIN'+sense)!;
   return <g key={sense}><Wire d={`M60 ${y}H190m48 0H390`}/><Dot x={60} y={y}/>
    <Net x={91} y={y-11} name={resistor.nodes.p}/><Part entry={resistor} x={214} y={y} rotation={270} active={is(resistor.device.id)} label="above"/>
    {inputDrop('VS'+sense,60,y)}
   </g>;
  })}
  {loop==='differential'&&<g>
   <rect className="psym-module" x="99" y="195" width="210" height="213" rx="4"/>
   <Wire d="M52 301H99M309 228H390M309 374H390"/>
   <Net x={55} y={290} name="DX"/><text className="psym-ref" x="204" y="285" textAnchor="middle">BVIP / BVIN</text>
   <text className="psym-value" x="204" y="306" textAnchor="middle">VICM ± DX/2</text><text className="psym-value" x="204" y="328" textAnchor="middle">差分驱动</text>
  </g>}
  {loop==='common'&&rows.map(({y,inner})=><g key={inner}><Wire d={`M126 ${y}H390`}/><Dot x={126} y={y}/>{inputDrop(inner,126,y)}</g>)}
  {rows.map(({y,leg,out})=>{
   const cap=get('CL'+leg)!,sw=get('SAMP'+leg),hold=get('CH'+leg),i=get('IPERT'+leg);
   const end=sw?882:1058;
   return <g key={leg}>
    <Wire d={closed?(leg==='P'?`M700 ${y}H763M773 ${y}H${end}`:`M700 ${y}H725M735 ${y}H${end}`):`M700 ${y}H${end}`}/>
    <Net x={716} y={y-13} name={out} anchor="start"/>
    <Dot x={808} y={y}/><Wire d={`M808 ${y}v12`} active={is(cap.device.id)}/><Part entry={cap} x={808} y={y+36} active={is(cap.device.id)} label="right"/><Ground x={808} y={y+60}/>
    {sw&&hold?<><Part entry={sw} x={906} y={y} rotation={270} active={is(sw.device.id)} label="none"/><Wire d={`M930 ${y}H1058M1020 ${y}v12`}/><Dot x={1020} y={y}/><Part entry={hold} x={1020} y={y+36} active={is(hold.device.id)} label="right"/><Net x={1020} y={y+75} name={hold.nodes.n}/><Net x={1018} y={y-13} name={sw.nodes.n}/><Net x={906} y={y-30} name={sw.nodes.cn}/><Net x={906} y={y+45} name={sw.nodes.cp}/><Wire d={`M906 ${y+24}v8`}/>
     <text className="psym-ref psym-active" x={941} y={y+24}>{sw.device.id}</text><text className="psym-value" x={941} y={y+39}>{partValue(sw.device)}</text></>:null}
    {kick&&i&&<><Dot x={948} y={y}/><Wire d={`M948 ${y}v12`} active/><Part entry={i} x={948} y={y+36} rotation={180} active label="right"/><Ground x={948} y={y+60}/></>}
    <circle className="psym-probe" cx={1058} cy={y} r="4.3"/>
   </g>;
  })}
  {get('IZ')&&<><Dot x={974} y={upper}/><Dot x={974} y={lower}/><Wire d={`M974 ${upper}V${mid-24}m0 48V${lower}`} active/><Part entry={get('IZ')!} x={974} y={mid} rotation={180} active label="right"/></>}
  {closed&&<>
   {/* Hop over the other output rail: a crossing without a junction is insulated. */}
   <Wire d="M365 228V64H530M578 64H761V222q14 6 0 12V374" active={is('RFP')}/>
   <Wire d="M365 374V511H530M578 511H737V380q-14 -6 0 -12V228" active={is('RFM')}/>
   <Part entry={get('RFP')!} x={554} y={64} rotation={90} active={is('RFP')} label="below"/>
   <Part entry={get('RFM')!} x={554} y={511} rotation={90} active={is('RFM')}/>
   <Dot x={365} y={upper}/><Dot x={365} y={lower}/><Dot x={737} y={upper}/><Dot x={761} y={lower}/>
  </>}
  <text className="psym-measure" x="1058" y="337" textAnchor="end">{sample?'V(HOLDP,HOLDN)':split?'Vcm = (OUTP + OUTN) / 2':'V(OUTP,OUTN)'}</text>
  {sample&&get('VCLK')&&<Supply entry={get('VCLK')!} x={925} y={548} active={is('VCLK')}/>}
  {loop==='differential'&&get('VLOOPD')&&<g>
   <path className="psym-divider" d="M26 514H1094"/>
   <text className="psym-section" x="26" y="545">返回路径 · 差模环路</text>
   <rect className="psym-module" x="204" y="595" width="206" height="106" rx="4"/>
   <Wire d="M102 622H204M102 674H204M410 648H592M640 648H828" active/>
   <Net x={108} y={611} name="OUTP" anchor="start"/><Net x={108} y={663} name="OUTN" anchor="start"/>
   <text className="psym-ref" x="307" y="640" textAnchor="middle">EVFB</text><text className="psym-value" x="307" y="663" textAnchor="middle">−V(OUTP,OUTN)</text>
   <Net x={465} y={637} name="DINT"/><Part entry={get('VLOOPD')!} x={616} y={648} rotation={90} active/>
   <Net x={755} y={637} name="DX"/><text className="psym-measure" x="828" y="654">→ BVIP / BVIN</text>
  </g>}
  {split&&<CommonPath get={get} focus={focus}/>}
 </svg>;
}
function CommonPath({get,focus}:Pick<Drawing,'get'|'focus'>){
 const rP=get('RSP'),rN=get('RSN'),cap=get('CSENSE')??get('CS'),inject=get('VLOOP'),load=get('RLOAD'),eaCap=get('CEA');
 if(!rP||!rN||!cap)return null;
 return <g>
  <path className="psym-divider" d="M26 514H1094"/>
  <text className="psym-section" x="26" y="545">共模回路 · 检测、比较、回控</text>
  <Wire d="M68 596H172m48 0H316V658M68 658H172m48 0H411M316 658v30M411 709H365M575 683H701"/>
  <Net x={74} y={583} name={rP.nodes.p} anchor="start"/><Net x={74} y={645} name={rN.nodes.p} anchor="start"/>
  <Part entry={rP} x={196} y={596} rotation={270} active={focus.includes('RSP')}/><Part entry={rN} x={196} y={658} rotation={270} active={focus.includes('RSN')}/>
  <Dot x={316} y={658}/><Net x={350} y={645} name="SENSE"/>
  <Part entry={cap} x={316} y={712} label="left"/><Ground x={316} y={736}/>
  <rect className="psym-module" x="411" y="626" width="164" height="110" rx="4"/>
  <text className="psym-sign" x="421" y="664">+</text><text className="psym-sign" x="421" y="715">−</text>
  <text className="psym-ref" x="495" y="669" textAnchor="middle">U2 · 5 MOS</text><text className="psym-value" x="495" y="691" textAnchor="middle">共模误差放大</text>
  <Net x={390} y={698} name="CMREF"/>
  {inject?<><Wire d="M701 683H734m48 0H897" active/><Part entry={inject} x={758} y={683} rotation={90} active/><Net x={643} y={670} name="EAOUT"/></>:<Wire d="M701 683H897"/>}
  <Net x={854} y={670} name="VBN"/><text className="psym-measure" x="897" y="689">→ U1 控制端</text>
  {load&&<><Dot x={604} y={683}/><Wire d="M604 683V728"/><Part entry={load} x={604} y={752} label="left"/><Wire d="M604 776v9"/><Net x={604} y={802} name={load.nodes.n}/></>}
  {eaCap&&<><Dot x={688} y={683}/><Wire d="M688 683V728" active={focus.includes('CEA')}/><Part entry={eaCap} x={688} y={752} label="right" active={focus.includes('CEA')}/><Ground x={688} y={776}/></>}
 </g>;
}

function SymbolPlate({drawing}:{drawing:Drawing}){
 const [zoom,setZoom]=useState(false),caption=useId();
 return <figure className="perf-symbol-plate" aria-label="模块级原理图" aria-describedby={caption}>
  <div className="perf-symbol-toolbar"><strong>模块级原理图</strong><span>SYMBOL VIEW</span><button type="button" onClick={()=>setZoom(v=>!v)} aria-pressed={zoom}>{zoom?<Minimize2 size={14}/>:<Maximize2 size={14}/>} {zoom?'适应窗口':'放大模块图'}</button></div>
  <div className={'perf-symbol-canvas'+(zoom?' is-zoom':'')} role="region" tabIndex={0} aria-label="可横向滚动的模块原理图"><CircuitDrawing {...drawing}/></div>
  <figcaption id={caption}>金色标出本轮激励或关键支路；同名网络相连，交叉处没有实心点则不连接。内部偏置和器件尺寸见管级图。</figcaption>
 </figure>;
}
export function PerformanceSymbolDiagram({graph,focus,noiseSource}:{graph:Schematic;focus:string[];noiseSource?:string}){
 const get=useMemo(()=>{
  const {pinNodes}=circuitConnections(graph),devices=new Map(graph.devices.map(d=>[d.id,d]));
  return (id:string)=>{const device=devices.get(id);return device&&{device,nodes:Object.fromEntries(['p','n','cp','cn'].map(pin=>[pin,pinNodes[id+':'+pin]]))};};
 },[graph]);
 return <SymbolPlate drawing={{get,focus,scan:graph.analysis.kind==='dc'?graph.analysis.source:undefined,noiseSource}}/>;
}

/** These two legacy fixtures use controlled sources outside the editable schematic.
 * Read the named passives and independent sources directly from their displayed netlist. */
export function PerformanceLoopSymbolDiagram({netlist,loop}:{netlist:string;loop:'common'|'differential'}){
 const devices=useMemo(()=>{
  const wanted=new Set(['VDD','VCMREF','VIP','VIN','VLOOP','VLOOPD','CLP','CLN','RSP','RSN','CS','RLOAD','CEA']);
  const map=new Map<string,DrawingDevice>();
  for(const line of netlist.split('\n')){
   const [raw,p,n,value,dc,acName,ac]=line.trim().split(/\s+/),id=raw.toUpperCase();
   if(!wanted.has(id)||!p||!n||!value)continue;
   const device=newDevice(id[0] as DeviceKind,id,0,0);
   if(device.kind==='V')Object.assign(device.values,{dc:value.toUpperCase()==='DC'?dc:value,ac:acName?.toUpperCase()==='AC'?ac:'0'});
   else device.values.value=value;
   map.set(id,{device,nodes:{p,n}});
  }
  return map;
 },[netlist]);
 if(!devices.has('CLP')||!devices.has('CLN'))return null;
 return <SymbolPlate drawing={{get:id=>devices.get(id),loop,focus:[loop==='common'?'VLOOP':'VLOOPD']}}/>;
}
