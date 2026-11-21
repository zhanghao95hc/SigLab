import { CourseMosScope,useCourseMosContext } from './CourseMosScope';
import { makeNetlist } from '../netlists';
import type { BaseLessonId as LessonId, Params } from '../models';
import { dacWeights, sarConvert } from '../models';
import { useEffect, useState } from 'react';
function CircuitDrawing({ lesson, params, step, selected, onSelect }: { lesson: LessonId; params: Params; step: number; selected: string; onSelect: (value: string) => void }) {
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width:680px)').matches);
  useEffect(() => { const media = matchMedia('(max-width:680px)'); const fn = () => setNarrow(media.matches); media.addEventListener('change', fn); return () => media.removeEventListener('change', fn); }, []);
  const mosScope=useCourseMosContext();
  const select=(name:string)=>{onSelect(name);if(name==='M1')mosScope?.inspect(name);};
  const hot = (name: string) => ({ role: 'button', tabIndex: 0, 'aria-label': `查看${name}`, onClick: () => select(name), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(name); } }, className: `circuit-hotspot ${selected === name ? 'selected' : ''}` });
  return <div className={`circuit-scroll ${lesson}`}><svg className="circuit" viewBox={narrow && lesson === 'mos' ? '120 0 500 265' : '0 0 760 265'} role="group" aria-label={lesson === 'mos' ? '共源放大器电路，点击节点或器件查看参数' : lesson === 'opamp' ? `${params.mode === 1 ? 'Ahuja 电流缓冲' : '普通 Miller 直接电容'}补偿小信号电路` : 'SAR ADC 系统框图'}>
    {lesson === 'mos' && <>
      <g className="wire"><path d="M390 32v22m0 57v27m0 57v37m-18 0h36m-30 7h24m-17 6h10M205 167h150m0-22v44m13-47v49m0-48h22v-12m-22 54h22v10M390 138h125"/><path d="M390 54l-7 6 14 10-14 10 14 10-14 10 7 11"/><path d="M378 185l-8-4 8-4" fill="currentColor"/><circle cx="390" cy="138" r="3" fill="currentColor"/><circle cx="205" cy="167" r="4"/><circle cx="515" cy="138" r="4"/><path d="M377 32h26M477 138v37m-10 0h20m-20 7h20m-10 0v48m-12 0h24m-19 6h14"/></g>
      <text x="408" y="35">VDD = 1.8 V</text><text x="408" y="87">RD = {params.rd} kΩ</text><text x="404" y="170">M1</text><text x="404" y="190" className="svg-muted">NMOS</text><text x="141" y="171">Vin</text><text x="529" y="143">Vout</text><text x="495" y="188" className="svg-muted">CL</text>
      <text x="404" y="210" className="course-mos-dim">W/L={params.width}/1 µm</text><text x="404" y="225" className="course-mos-dim">nf=1  m=1</text><g data-course-mos="M1" {...hot('M1')}><rect x="343" y="128" width="72" height="76" rx="8"/></g><g {...hot('Vout')}><rect x="505" y="119" width="76" height="40" rx="8"/></g><g {...hot('RD')}><rect x="369" y="48" width="115" height="72" rx="8"/></g>
    </>}
    {lesson === 'opamp' && <>
      <g className="wire"><path d="M68 135h30m27 0h25m110 0h100m120 0h170M300 135v28m-10 0h20m-20 7h20m-10 0v36m-12 0h24M590 135v94H112V148M635 135v28m-10 0h20m-20 7h20m-10 0v36m-12 0h24M590 135V50H488m0-14v28m-8-28v28"/><circle cx="112" cy="135" r="13"/><circle cx="300" cy="135" r="3" fill="currentColor"/><circle cx="590" cy="135" r="3" fill="currentColor"/></g>
      <text x="24" y="140">Vin</text><text x="92" y="116">+</text><text x="124" y="168">−</text><text x="658" y="140">Vout</text><text x="305" y="121">v₁</text>
      <g {...hot('第一级')}><rect x="150" y="105" width="110" height="60" rx="7"/><text x="205" y="132" textAnchor="middle">−gm₁ R₁</text><text x="205" y="151" textAnchor="middle" className="svg-muted">第一级</text></g>
      <g {...hot('第二级')}><rect x="360" y="105" width="120" height="60" rx="7"/><text x="420" y="132" textAnchor="middle">−gm₂ R₂</text><text x="420" y="151" textAnchor="middle" className="svg-muted">第二级</text></g>
      <text x="315" y="184" className="svg-muted">C₁</text><text x="650" y="184" className="svg-muted">CL + Co</text><text x="484" y="25" textAnchor="middle">Cc = {params.cc} pF</text>
      {params.mode === 1 ? <><g className="wire"><path d="M480 50h-80m-70 0h-30v85M322 45l-8 5 8 5"/></g><g {...hot('电流缓冲器')}><rect x="330" y="29" width="70" height="43" rx="6"/><text x="365" y="54" textAnchor="middle" className="svg-muted">电流缓冲</text></g><text x="444" y="78" textAnchor="middle" className="svg-muted">vb · Rin ∥ Cb</text><text x="300" y="21" className="svg-muted">← iB</text></> : <><path className="wire" d="M480 50H300v85"/><text x="370" y="76" className="svg-muted">直接跨接 · Rz = 0</text></>}
      <g {...hot('补偿电容')}><rect x="464" y="29" width="42" height="43" rx="6"/></g>
      <text x="380" y="254" textAnchor="middle" className="svg-muted">β = 1 · 两级反相 · 归一化小信号模型，不含偏置或电源轨</text>
    </>}
    {lesson === 'sar' && (() => {
      const m = sarConvert(params.vin, params.offset / 1000, dacWeights(params.mismatch)), current = step ? m.steps[step - 1].code : 0, dac = step ? m.steps[step - 1].dac : 0;
      return <>
        <g className="wire"><path d="M56 95h62m120 0h65m111 0h65m125 0h58M362 132v55H300m180 0h62v-55"/><path d="M354 86l8 9-8 9M461 86l8 9-8 9"/></g>
        <text x="20" y="68">Vin</text><text x="28" y="119" className="svg-muted">{params.vin.toFixed(3)} V</text>
        <g {...hot('采样保持')}><rect x="118" y="64" width="120" height="64" rx="7"/><text x="178" y="91" textAnchor="middle">采样保持</text><text x="178" y="114" textAnchor="middle" className="svg-muted">{params.vin.toFixed(3)} V</text></g>
        <g {...hot('比较器')}><path d="M303 58v78l111-39z" className="wire"/><text x="320" y="93">+</text><text x="320" y="121">−</text><text x="344" y="100">CMP</text></g>
        <g {...hot('SAR 寄存器')}><rect x="479" y="64" width="125" height="64" rx="7"/><text x="542" y="91" textAnchor="middle">SAR 寄存器</text><text x="542" y="114" textAnchor="middle" className="svg-mono">{current.toString(2).padStart(8, '0')}</text></g>
        <g {...hot('电容 DAC')}><rect x="300" y="160" width="180" height="53" rx="7"/><text x="390" y="182" textAnchor="middle">8 位电容 DAC</text><text x="390" y="202" textAnchor="middle" className="svg-muted">试探电压 {dac.toFixed(4)} V</text></g>
        <text x="663" y="99" className="svg-mono">{step === 8 ? current : '···'}</text><text x="380" y="250" textAnchor="middle" className="svg-muted">{step === 0 ? '已采样，等待 MSB 试探' : step === 8 ? '转换完成，保持输出码' : `已完成 ${step} / 8 位判决`}</text>
      </>;
    })()}
  </svg>{narrow && lesson !== 'mos' && <p className="diagram-hint">电路可横向滑动查看</p>}</div>;
}

export function Circuit(props:Parameters<typeof CircuitDrawing>[0]){const content=<CircuitDrawing {...props}/>;try{return <CourseMosScope {...({endpoint:'/api/spice' as const,payload:{id:props.lesson,params:props.params},netlist:props.lesson==='mos'?makeNetlist('mos',props.params):''})}>{content}</CourseMosScope>;}catch{return content;}}
