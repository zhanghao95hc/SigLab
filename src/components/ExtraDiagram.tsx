import { CourseMosScope } from './CourseMosScope';
import { makeCourseReference } from '../courseReference';
import { createContext, useContext, useId } from 'react';
import type { ExtraLessonId, Params } from '../models';
import type { ExtraModel } from '../extraModels';
import { MosSymbol } from './OpampMosSchematic';
import { FoldedSchematic } from './FoldedSchematic';
const DiagramSelection = createContext('');
const notes: Record<ExtraLessonId, Record<string, string>> = {
  folded: { MT:'输入尾源：决定输入对总电流，不由本例 CMFB 调节。',M1:'正输入 NMOS，D 接 fxL，G 接 vip，S 接 tail；左输出为 outn。',M2:'负输入 NMOS，D 接 fxR，G 接 vin，S 接 tail。',MPBL:'顶部 PMOS 电流源，向 fxL 提供 IB。',MPBR:'顶部 PMOS 电流源，向 fxR 提供 IB。',MPCL:'折叠 PMOS 共栅，S 接 fxL，D 接 outn，电流为 IB−Itail/2。',MPCR:'折叠 PMOS 共栅，S 接 fxR，D 接 outp。',MNCL:'下拉 NMOS 共栅，D 接 outn、S 接 nsL、G 接 VBNC。',MNCR:'下拉 NMOS 共栅，D 接 outp、S 接 nsR、G 接 VBNC。',MNSL:'底部 NMOS 下拉源，栅接 VBN。VBN 上升使下拉增加，形成共模负反馈。',MNSR:'右侧共同下拉源；和 MNSL 共用 VBN，影响平均电压。' },
  intro: { r: 'R 与 C 决定时间常数 RC。DC 时电容开路，理想输出没有电阻压降。', cap: '电容从输出接地。初始电压为 0 V，充电斜率满足 C·dV/dt=(Vin−Vout)/R。', out: '同一输出节点分别做 DC、AC 和瞬态测量，比较前先核对偏置、激励、单位和时间。' },
  device: { M1: 'NMOS：D 接 VDS 偏置，G 接 VGS 偏置，S 与 B 接地。当前曲线是固定端电压的器件特性，未加入负载线。' },
  bias: { M1: '左 NMOS 输入管：D 接 PMOS 镜像参考，G 接 VCM+Vd/2，S 接公共尾节点，B 接 VSS。', M2: '右 NMOS 输入管：D 接输出节点，G 接 VCM−Vd/2，S 接尾节点，B 接 VSS。', M3: '二极管连接 PMOS：D/G 短接，S/B 接 VDD，建立镜像栅压。', M4: 'PMOS 镜像负载：D 接输出，G 接 M3 栅端，S/B 接 VDD。δ 表示与输入参考支路的电流比例偏差。', M5: '尾 NMOS：D 接公共源节点，G 接外部 VBN，S/B 接 VSS。行为模型将其电流理想化，并检查最低 0.15 V 漏源余量。' },
  noise: { noise: '输入参考白噪声和 1/f 功率谱；积分范围 10 Hz～B，输出 rms 再乘 G。', gain: '静态三阶传输 y=G(x−a₃x³)，同时改变基波幅度与三次谐波。', out: 'SNDR 用实际基波功率除以积分噪声加三次谐波功率。此处为解析预算。' },
  sampling: { cap: 'Cs 是采样电容：减小它可加快 RC 建立，却增大充分建立后的 kT/C 噪声。', switch: '理想开关：φ1 导通采样、φ2 断开保持。总采样电阻包含源电阻与 Ron。', cf: '开关电容积分器 Cf 固定 100 pF。φ1 采入 Cs·Vin，φ2 向虚地转移，单次 ΔVout=−Cs/Cf·Vin。' },
  comparator: { latch: '先用增益 10 的前放产生种子，再以 τ 指数再生。失调改变种子符号；零有效输入保持未决。', ref: 'Rref 与 Cref 决定参考恢复时间。ΔQ/Cref 是初始压降，此参考支路独立于上方比较器，不自动耦合。', cap: '加大 Cref 同时降低初始压降和增大恢复时间常数，需在指定时刻核对残差。' },
  dac: { out: '各电容顶板相连；假定顶板先复位为 0 V，再通过底板切换产生电荷重分配。dummy 为 1 单位并接地。', bit: '点击任意电容组可翻转相应数字位。下方为理想 SPDT 到 0 / VREF，未包含 MOS 开关注入或建立。' },
  architectures: { flash: '基本 Flash 并行比较，数量 2ᴺ−1。本图只画代表性比较器，页面指标给出实际估算数量。', sar: 'SAR 每位复用一个比较器；本页采用 N+2 拍转换预算，两个附加周期表示采集和控制。', pipe: 'Pipeline 多个样本并行推进。每个样本仍须穿过全部级，故输出间隔与端到端延迟不同。' },
  delta: { sum: '累积输入与前一拍反馈之差：s[n]=s[n−1]+x[n]−y[n−1]。', quantizer: '真实逐拍 1 位量化器输出 ±1，未用白噪声替代实际循环。线性 NTF 仅作为另外一项近似比较。', feedback: '一拍延迟保证数字因果性。反馈量化电平为 ±1 V，输入必须保留范围余量。', chain: '独立 12 位 SAR 行为采集链：冻结输入 RC 更新、独立高斯输入参考噪声、理想量化、FFT；不是上方 ΔΣ 的后级。', cap: 'kT/C 与其他互不相关随机项做 RSS；满幅建立残差单独检查，不混入随机噪声方差。' },
};
export function diagramNote(id: ExtraLessonId, node: string) { return notes[id][node] || (id === 'dac' && node.startsWith('b') ? notes.dac.bit : '点击电路中的器件或模块，查看节点和模型约定。'); }
function Hot({ id, label, x, y, w, h, children, onSelect, boxed = false }: { id: string; label: string; x: number; y: number; w: number; h: number; children: React.ReactNode; onSelect: (s: string) => void; boxed?: boolean }) {
  const selected = useContext(DiagramSelection) === id;
  return <g className={'unit-hot' + (boxed ? ' unit-box' : '') + (selected ? ' principle-selected' : '')} role="button" aria-pressed={selected} aria-label={'查看' + label} tabIndex={0} onClick={() => onSelect(id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); } }}><rect x={x} y={y} width={w} height={h} rx="6"/>{children}</g>;
}
function Box({ id, label, x, y = 115, w = 130, h = 75, sub, onSelect }: { id: string; label: string; x: number; y?: number; w?: number; h?: number; sub?: string; onSelect: (s: string) => void }) {
  return <Hot boxed id={id} label={label} x={x} y={y} w={w} h={h} onSelect={onSelect}><text x={x + w / 2} y={y + h / 2 - (sub ? 5 : -5)} textAnchor="middle">{label}</text>{sub && <text className="unit-small" x={x + w / 2} y={y + h / 2 + 18} textAnchor="middle">{sub}</text>}</Hot>;
}
const Ground = ({ x, y }: { x: number; y: number }) => <path className="wire" d={'M' + (x - 14) + ' ' + y + 'h28m-23 6h18m-13 6h8'}/>;
function Mos({ id, pmos = false, x, y, onSelect }: { id: string; pmos?: boolean; x: number; y: number; onSelect: (s: string) => void }) {
  const selected = useContext(DiagramSelection) === id;
  return <MosSymbol selected={selected} onSelect={() => onSelect(id)} device={{ id, type: pmos ? 'PMOS' : 'NMOS', d: '', g: '', s: '', b: '', w: NaN, role: id === 'M5' ? '尾电流源' : '器件', detail: '', x, y }}/>;
}
function ExtraDiagramDrawing({ lesson, params: p, model: m, phase, selectedView, tick, onSelect, selected = '', topology, inspectionOnly = false }: { lesson: ExtraLessonId; params: Params; model: ExtraModel; phase: number; selectedView: string; tick: number; onSelect: (id: string) => void; selected?: string; topology?: 'sample-hold' | 'charge-transfer'; inspectionOnly?: boolean }) {
  const marker = useId();
  if (lesson === 'folded') return <FoldedSchematic params={p} selected={selected} onSelect={onSelect} reference={inspectionOnly}/>;
  const isHold = lesson === 'sampling' && (topology === 'sample-hold' || (!topology && phase === 0));
  const dacOutput = lesson === 'dac' && m.weights ? m.weights.reduce((sum, weight, i) => sum + ((p.code & (1 << (7 - i))) ? weight : 0), 0) / (1 + m.weights.reduce((a, b) => a + b, 0)) : 0;
  let body: React.ReactNode;
  if (lesson === 'intro') body = <>
    <path className="wire" d="M90 175h100m140 0h240v20"/><text x="75" y="150">Vin</text><text className="unit-small" x="75" y="220">{p.amplitude} V 阶跃</text>
    <Hot id="r" label="串联电阻 R" x={185} y={125} w={150} h={100} onSelect={onSelect}><path className="wire" d="M190 175h20l10-13 20 26 20-26 20 26 10-13h40"/><text x="260" y="145" textAnchor="middle">R = {p.r} kΩ</text></Hot>
    <Hot id="cap" label="滤波电容 C" x={510} y={205} w={150} h={100} onSelect={onSelect}><path className="wire" d="M570 195v35m-18 0h36m-36 12h36m-18 0v35"/><text x="605" y="250">C = {p.c} pF</text></Hot><Ground x={570} y={277}/>
    <Hot id="out" label="输出测量" x={535} y={110} w={170} h={80} onSelect={onSelect}><text x="610" y="143">Vout</text><text className="unit-small" x="610" y="165">DC · AC · TRAN</text></Hot><circle className="junction" cx="570" cy="175" r="4"/><text className="unit-small" x="75" y="320">同一电路 · 三种分析 · τ = {(p.r * p.c * .001).toFixed(3)} μs</text>
  </>;
  else if (lesson === 'device') body = <>
    <Mos id="M1" x={390} y={185} onSelect={onSelect}/><path className="wire" d="M390 155V90h150M390 215v65M175 185h175"/><Ground x={390} y={280}/><text x="170" y="160">VGS = {p.vgs} V</text><text x="535" y="82">VDS = {p.vds} V</text><text className="unit-small" x="480" y="225">W/L = {p.width}/1 μm/μm</text><text className="unit-small" x="480" y="250">B → VSS · λ = {p.lambda} V⁻¹</text><text className="unit-small" x="100" y="335">理想电压源固定端电压 · D/G/S 标注 · 体端接源端</text>
  </>;
  else if (lesson === 'bias') body = <>
    <path className="wire" d="M170 35h450M260 35v25M500 35v25M260 120v35M500 120v35M260 215v20h240v-20M380 235v25M380 320v10M120 185h100M420 185h40M310 290h30M260 130H190V90h30M190 130h240V90h30M500 140h130"/>
    <Mos id="M1" x={260} y={185} onSelect={onSelect}/><Mos id="M2" x={500} y={185} onSelect={onSelect}/><Mos id="M3" pmos x={260} y={90} onSelect={onSelect}/><Mos id="M4" pmos x={500} y={90} onSelect={onSelect}/><Mos id="M5" x={380} y={290} onSelect={onSelect}/><Ground x={380} y={330}/>
    <g className="junction"><circle cx="260" cy="130" r="3.5"/><circle cx="380" cy="235" r="3.5"/><circle cx="500" cy="140" r="3.5"/></g><text x="170" y="25">VDD = 1.8 V</text><text className="unit-small" x="80" y="169">VCM + Vd/2</text><text className="unit-small" x="395" y="169">VCM − Vd/2</text><text className="unit-small" x="575" y="130">iout = (1+δ)I₁−I₂</text><text className="unit-small" x="309" y="278">VBN</text><text className="unit-small" x="490" y="310">Itail = {p.tail} μA</text><text className="unit-small" x="60" y="360">PMOS B→VDD · NMOS B→VSS · 示意拓扑，电流模型理想化尾支路与比例失配</text>
  </>;
  else if (lesson === 'noise') body = <>
    <path className="wire" d="M60 150h165m50 0h75m150 0h190M250 270v-95"/><circle className="wire" cx="250" cy="150" r="25"/><text x="242" y="157">+</text><text x="70" y="130">x = A sin ωt</text>
    <Box id="gain" label="G(x − a₃x³)" x={350} w={150} sub={'G = ' + p.gain + ' · a₃ = ' + p.cubic} onSelect={onSelect}/><Box id="noise" label="输入参考噪声" x={160} y={260} w={180} h={55} sub={p.en + ' nV/√Hz · fc=' + p.corner + ' Hz'} onSelect={onSelect}/>
    <Box id="out" label="输出与 SNDR" x={565} sub={m.metrics[3][1]} onSelect={onSelect}/><text className="unit-small" x="70" y="345">噪声与信号以功率口径合成 · 图示为行为级信号流</text>
  </>;
  else if (isHold) body = <>
    <path className="wire" d="M65 175h100m120 0h65m100 0h160v20"/><text x="65" y="150">Vin</text><Hot id="switch" label="采样开关" x={340} y={105} w={130} h={110} onSelect={onSelect}><path className="wire" d={'M350 175h15m60 0h25' + (topology && phase === 1 ? 'M365 175h60' : 'M365 175l60-28')}/><circle className="wire" cx="365" cy="175" r="3"/><circle className="wire" cx="425" cy="175" r="3"/><text x="400" y="125" textAnchor="middle">φ1 采样 / φ2 保持</text></Hot>
    <path className="wire" d="M165 175h15l10-12 20 24 20-24 20 24 10-12h25"/><text className="unit-small" x="220" y="140" textAnchor="middle">R = {p.ron} kΩ</text>
    <Hot id="cap" label="采样电容 Cs" x={540} y={190} w={175} h={110} onSelect={onSelect}><path className="wire" d="M610 195v30m-18 0h36m-36 12h36m-18 0v38"/><text x="640" y="250">Cs = {p.cap} pF</text></Hot><Ground x={610} y={275}/><text x="615" y="150">Vhold</text><text className="unit-small" x="65" y="330">tacq = {m.values.acq.toFixed(3)} μs · 有限 RC 建立与 kT/C 分别检查</text>
  </>;
  else if (lesson === 'sampling') body = <>
    <text x="70" y="70">{phase === 1 ? 'φ1：采样，求和端隔离' : phase === 2 ? 'φ2：电荷转移至虚地' : '死区：φ1、φ2 均断开'}</text>
    <path className="wire" d="M70 180h70M210 180h60m12 0h55v45M220 180v80h70M360 260h100v-80h40M500 150v80l100-40zM600 190h95M650 190v-90H572m-12 0H460v80M500 210h-25v90"/><path className="wire" d="M270 165v30m12-30v30M560 85v30m12-30v30"/>
    <path className={'wire ' + (phase === 1 ? 'phase-on' : '')} d={phase === 1 ? 'M140 180h70' : 'M140 180l70-25'}/>
    <path className={'wire ' + (phase === 2 ? 'phase-on' : '')} d={phase === 2 ? 'M290 260h70' : 'M290 260l70-25'}/>
    <Ground x={337} y={225}/><Ground x={475} y={300}/><text className="unit-small" x="160" y="155">φ1</text><text className="unit-small" x="310" y="245">φ2</text><text x="75" y="157">Vin=0.5 V</text><text className="unit-small" x="260" y="140">Cs={p.cap} pF</text><text x="505" y="181">−</text><text x="505" y="219">+</text>
    <Hot id="cap" label="采样电容 Cs" x={245} y={115} w={80} h={95} onSelect={onSelect}><text className="unit-small" x={285} y={112} textAnchor="middle">Cs 信号端</text></Hot><Hot id="switch" label="非重叠两相开关" x={127} y={152} w={95} h={50} onSelect={onSelect}><title>φ1 与 φ2 不同时导通</title></Hot><Hot id="cf" label="反馈电容 Cf" x={515} y={42} w={145} h={70} onSelect={onSelect}><text x="585" y="72" textAnchor="middle">Cf=100 pF</text></Hot><text className="unit-small" x="610" y="220">Vout</text><text className="unit-small" x="70" y="330">理想运放与非重叠两相 · 单拍 ΔVout = {(-p.cap / 200).toFixed(3)} V · 不含输出限幅</text>
  </>;
  else if (lesson === 'comparator') body = <>
    <text x="65" y="65">ΔVin + Vos</text><path className="wire" d="M65 100h155m150 0h150m150 0h55"/><Box id="latch" label="前放 + 再生" x={220} y={62} w={150} sub={'τ = ' + p.tau + ' ns'} onSelect={onSelect}/><Box id="latch" label="判决 / 未决" x={520} y={62} w={150} sub={m.metrics[2][1] + ' · 时限 ' + p.deadline + ' ns'} onSelect={onSelect}/>
    <path className="wire" d="M65 245h105l10-12 20 24 20-24 20 24 10-12h340v10M520 245v-25"/><Hot id="ref" label="参考输出电阻" x={155} y={190} w={180} h={70} onSelect={onSelect}><text x="230" y="220" textAnchor="middle">Rref = {p.rref} Ω</text></Hot><text x="65" y="225">VREF</text>
    <Hot id="cap" label="参考储能电容" x={530} y={255} w={190} h={100} onSelect={onSelect}><path className="wire" d="M590 255v25m-18 0h36m-36 12h36m-18 0v35"/><text className="unit-small" x="625" y="303">Cref={p.cref} pF</text></Hot><Ground x={590} y={327}/><text className="unit-small" x="420" y="200">一次抽取 ΔQ={p.charge} fC</text><text className="unit-small" x="65" y="350">上下两个独立行为实验 · 参考恢复波形未注入上方判决</text>
  </>;
  else if (lesson === 'dac') body = <>
    <path className="wire" d="M50 80h680"/><Hot id="out" label="DAC 顶板输出" x={535} y={10} w={190} h={60} onSelect={onSelect}><text x="630" y="45" textAnchor="middle">VDAC = {dacOutput.toFixed(4)} V</text></Hot>
    {Array.from({ length: 8 }, (_, i) => { const x = 75 + i * 78, bit = 7 - i, active = Boolean(p.code & (1 << bit)); return <Hot key={bit} id={'b' + bit} label={'电容组 b' + bit + '，当前 ' + (active ? '1' : '0')} x={x - 34} y={100} w={70} h={180} onSelect={onSelect}><path className="wire" d={'M' + x + ' 80v55m-12 0h24m-24 10h24m-12 0v38m0 0l' + (active ? '18 25' : '-18 25')}/><circle className="wire" cx={x - 18} cy="208" r="3"/><circle className="wire" cx={x + 18} cy="208" r="3"/><text className="unit-small" x={x} y="119" textAnchor="middle">{(m.weights?.[i] || 0).toFixed(2)} C</text><text className="unit-small" x={x - 18} y="231" textAnchor="middle">0</text><text className="unit-small" x={x + 18} y="231" textAnchor="middle">1 V</text><text className={active ? 'unit-bit active' : 'unit-bit'} x={x} y="265" textAnchor="middle">b{bit} = {active ? '1' : '0'}</text></Hot>; })}
    <path className="wire" d="M730 80v65m-12 0h24m-24 10h24m-12 0v55"/><Ground x={730} y={210}/><text className="unit-small" x="730" y="250" textAnchor="middle">dummy 1 C</text><text className="unit-small" x="50" y="325">{inspectionOnly ? '点击电容组查看 · 按讲解步骤切换示例码' : '点击电容组翻转对应数字位'} · 理想底板开关 · VREF=1 V · 顶板预先复位</text>
  </>;
  else if (lesson === 'architectures' && p.arch === 2) {
    const count = Math.ceil(p.bits / 2), width = 630 / count;
    body = <><text x="65" y="65">Pipeline · {count} 级 · 当前第 {tick} 拍</text><path className="wire" d="M35 180h710"/>{Array.from({ length: count }, (_, i) => <Box key={i} id="pipe" label={'第 ' + (i + 1) + ' 级'} x={55 + i * width} y={140} w={width - 12} h={80} sub={tick > i ? '样本 ' + (tick - 1 - i) : '空'} onSelect={onSelect}/>)}<text x="65" y="290">{tick >= count ? '本拍输出：样本 ' + (tick - count) : '流水线尚未充满'}</text><text className="unit-small" x="65" y="330">每拍所有级同时推进 · 延迟 S 拍 · 充满后每拍输出</text></>;
  }
  else if (lesson === 'architectures') body = p.arch === 0 ? <>
    <path className="wire" d="M65 175h100M165 90v170m0-170h80m-80 85h80m-80 85h80M375 90h130v170M375 175h130M375 260h130M635 175h95"/>
    {[90, 175, 260].map((y, i) => <Box key={y} id="flash" label={'比较器 ' + (i + 1)} x={245} y={y - 27} w={130} h={55} onSelect={onSelect}/>)}<Box id="flash" label="编码器" x={505} y={135} sub={m.metrics[0][1] + ' 个比较器'} onSelect={onSelect}/><text x="65" y="155">Vin</text><text className="unit-small" x="65" y="330">仅画代表性比较器 · 数量 2ᴺ−1 · 比较和编码假定两拍延迟</text>
  </> : <>
    <path className="wire" d="M50 175h80M260 175h85M475 175h85M625 210v65H195v-65"/><Box id="sar" label="采样保持" x={130} y={137} onSelect={onSelect}/><Box id="sar" label="比较器 + DAC" x={345} y={137} sub="一个比较器逐位复用" onSelect={onSelect}/><Box id="sar" label="SAR 控制" x={560} y={137} sub={p.bits + '+2 拍 / 转换'} onSelect={onSelect}/><text className="unit-small" x="65" y="330">采集与控制各一拍 · N 次串行比较 · 未展开异步时序</text>
  </>;
  else if (lesson === 'delta' && selectedView.startsWith('chain')) body = <>
    <path className="wire" d="M35 175h710"/><Box id="chain" label="前端噪声" x={45} y={137} w={115} sub={p.frontnoise + ' μV rms'} onSelect={onSelect}/><Box id="cap" label="RC 采样" x={190} y={137} w={115} sub={p.cap + ' pF · ' + p.acq + ' μs'} onSelect={onSelect}/><Box id="chain" label="比较 / 参考" x={335} y={137} w={115} sub="50 / 30 μV rms" onSelect={onSelect}/><Box id="chain" label="12 位量化" x={480} y={137} w={115} sub="理想 SAR 结果" onSelect={onSelect}/><Box id="chain" label="FFT" x={625} y={137} w={110} sub="1024 点 · 100 kS/s" onSelect={onSelect}/><text className="unit-small" x="65" y="300">随机项 RSS 与满幅建立分开检查 · 本支路与 ΔΣ 调制器独立</text>
  </>;
  else body = <>
    <path className="wire" d="M35 150h100m50 0h80m130 0h80m130 0h150M675 150v135H165v-110"/><circle className="wire" cx="160" cy="150" r="25"/><text x="150" y="155">+</text><text x="176" y="190">−</text><text x="35" y="125">x[n]</text>
    <Box id="sum" label="积分累加器" x={265} sub="s[n−1] + 差值" onSelect={onSelect}/><Box id="quantizer" label="1 位量化器" x={475} sub="y[n] = ±1" onSelect={onSelect}/><Box id="feedback" label="延迟 z⁻¹ / DAC" x={345} y={255} w={185} h={60} sub="前一拍输出 ±1 V" onSelect={onSelect}/><text className="unit-small" x="65" y="350">8192 点实际循环 · OSR={p.osr} · 积分器与反馈因果延迟明确</text>
  </>;
  return <DiagramSelection.Provider value={selected}><div className="unit-canvas" tabIndex={0} role="region" aria-label={inspectionOnly ? '原理电路画布' : '实验电路画布'}><svg className="circuit unit-diagram mos-schematic" viewBox={isHold ? '0 85 780 270' : '0 0 780 380'} role="group" aria-label={lesson + ' 电路'}><defs><marker id={marker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10" fill="var(--trace-primary)"/></marker></defs>{body}</svg></div></DiagramSelection.Provider>;
}

export function ExtraDiagram(props:Parameters<typeof ExtraDiagramDrawing>[0]){const content=<ExtraDiagramDrawing {...props}/>;if(props.lesson!=='device'&&props.lesson!=='bias')return content;try{return <CourseMosScope endpoint="/api/course-reference" payload={{kind:props.lesson,params:props.params}} netlist={makeCourseReference(props.lesson,props.params)}>{content}{props.lesson==='bias'&&<p className="plot-note">MOS 参考采用 L=1 µm、按 Itail 与 VOV 选定 W，M5 为真实尾管；输出由开路负载自行建立。原行为曲线中的镜像差分电流属于规定输出电压下的理想化模型，两者观察条件不同。</p>}</CourseMosScope>;}catch{return content;}}
