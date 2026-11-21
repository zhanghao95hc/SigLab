import type { MotionDemo, MotionFrame, MotionBlock } from '../motionModels';
import { motionColors } from '../motionModels';

const [teal, amber, blue] = motionColors;
const wire = 'var(--motion-wire)';
const clamp = (v = .5) => Math.max(0, Math.min(1, v));
function Dot({ x, y, color = teal }: { x: number; y: number; color?: string }) { return <g fill={color}><circle cx={x} cy={y} r={9} opacity={.12}/><circle cx={x} cy={y} r={3.5}/></g>; }
function Cap({ x, y, level = 0, label }: { x: number; y: number; level?: number; label: string }) {
  return <g><rect x={x - 25} y={y - 32} width={50} height={64} rx={5} fill="var(--surface-raised)"/><rect x={x - 24} y={y + 31 - 62 * clamp(level)} width={48} height={62 * clamp(level)} rx={4} fill={amber} opacity={.22}/><path d={`M${x},${y - 50} V${y - 6} M${x - 22},${y - 6} H${x + 22} M${x - 22},${y + 6} H${x + 22} M${x},${y + 6} V${y + 50}`} fill="none" stroke={amber} strokeWidth={2}/><text x={x} y={y + 74} textAnchor="middle">{label}</text></g>;
}
function Switch({ x, y, closed }: { x: number; y: number; closed: boolean }) { return <g fill="none" stroke={closed ? teal : wire} strokeWidth={2.5}><path d={`M${x - 36},${y} H${x - 20} M${x + 20},${y} H${x + 36} M${x - 18},${y} L${x + 18},${closed ? y : y - 20}`}/><circle cx={x - 20} cy={y} r={3}/><circle cx={x + 20} cy={y} r={3}/></g>; }
function Box({ b, x, y, width = 150, color = teal }: { b: MotionBlock; x: number; y: number; width?: number; color?: string }) {
  return <g><rect x={x} y={y} width={width} height={68} rx={6} fill="var(--canvas)" stroke={b.active ? color : wire} strokeWidth={b.active ? 1.8 : 1}/><rect x={x + 1} y={y + 62} width={(width - 2) * clamp(b.level)} height={4} rx={2} fill={color}/><text x={x + width / 2} y={y + 25} textAnchor="middle" fill={b.active ? color : 'var(--muted)'}>{b.label}</text><text className="motion-svg-value" x={x + width / 2} y={y + 48} textAnchor="middle">{b.value}</text></g>;
}
function FlowScene({ demo, frame, progress }: { demo: MotionDemo; frame: MotionFrame; progress: number }) {
  const n = frame.blocks.length, columns = Math.min(4, n), width = n > 4 ? 148 : Math.min(185, 620 / columns), gap = n > 4 ? 22 : (700 - columns * width) / Math.max(1, columns - 1), start = (800 - (columns * width + (columns - 1) * gap)) / 2;
  return <>{frame.blocks.map((b, i) => { const col = i % columns, row = Math.floor(i / columns), x = start + col * (width + gap), y = n > 4 ? 22 + row * 104 : 62; return <g key={i}>
    {col < columns - 1 && i < n - 1 && <><path d={`M${x + width},${y + 34} H${x + width + gap}`} stroke={wire} fill="none" strokeWidth={2}/>{b.active && <Dot x={x + width + gap * ((progress * 7 + i / columns) % 1)} y={y + 34} color={motionColors[i % 4]}/>}</>}
    {i === columns - 1 && n > columns && <path d={`M${x + width / 2},${y + 68} V${y + 86} H${start + width / 2} V${y + 104}`} stroke={wire} fill="none" strokeDasharray="5 5"/>}
    <Box b={b} x={x} y={y} width={width} color={motionColors[i % 4]}/>
  </g>; })}{(demo.kind === 'delta' || demo.kind === 'sar') && <><path d="M610,139 V181 H210 V139" stroke={amber} strokeWidth={1.8} strokeDasharray="6 5" fill="none"/><text x={410} y={204} fill={amber} textAnchor="middle">{demo.kind === 'delta' ? '上一拍的 1 位输出反馈' : '寄存器更新下一次 DAC 试探'}</text><Dot x={610 - 400 * ((progress * 6) % 1)} y={181} color={amber}/></>}</>;
}
export function MotionScene({ demo, frame, progress }: { demo: MotionDemo; frame: MotionFrame; progress: number }) {
  const b = frame.blocks, moving = (progress * 4) % 1;
  let scene;
  if (demo.kind === 'rc' || demo.kind === 'sampling') {
    const sampling = demo.kind === 'sampling', closed = !sampling || frame.phase === 1;
    scene = <><path d="M100,105 H262 M338,105 H560 V151 M560,105 H700 M560,201 V220" stroke={wire} strokeWidth={2} fill="none"/>
      <circle cx={100} cy={105} r={26} stroke={teal} strokeWidth={2} fill="var(--canvas)"/><text x={100} y={110} textAnchor="middle" fill={teal}>Vin</text>
      {sampling ? <Switch x={300} y={105} closed={closed}/> : <path d="M262,105 l8,-12 12,24 12,-24 12,24 12,-24 12,24 8,-12" fill="none" stroke={teal} strokeWidth={2}/>}
      <text x={300} y={61} textAnchor="middle">{b[1].label}</text><text x={300} y={149} textAnchor="middle" fill={closed ? teal : 'var(--muted)'}>{closed ? '导通 / 建立' : '断开 / 保持'}</text>
      <Cap x={560} y={176} level={b[2].level} label={b[2].label}/><text x={680} y={86} textAnchor="middle" fill={amber}>{b[2].value}</text><text x={100} y={166} textAnchor="middle">{b[0].value}</text>
      {closed && clamp(b[1].level) > .00001 && <Dot x={140 + 390 * moving} y={105}/>}<path d="M542,226 H578 M549,232 H571 M555,238 H565" stroke={wire} fill="none"/>
    </>;
  } else if (demo.kind === 'mos') {
    scene = <><path d="M120,129 H340 M384,56 V104 H370 M370,154 H384 V205 M370,104 V154 M356,104 V154 M384,56 H650 M384,205 H650" stroke={wire} fill="none" strokeWidth={2}/><path d="M356,104 V154" stroke={teal} strokeWidth={5}/><path d="M370,105 V154" stroke={amber} strokeWidth={3 + 7 * clamp(b[1].level)} opacity={b[1].active ? .8 : .1}/>
      <text x={190} y={100} textAnchor="middle" fill={teal}>{b[0].label}</text><text x={190} y={155} textAnchor="middle">{b[0].value}</text><text x={520} y={38} textAnchor="middle" fill={amber}>{demo.id === 'device' ? '漏极 VDS' : b[2].label}</text><text x={590} y={86} textAnchor="middle">{demo.id === 'device' ? frame.values[1].value : b[2].value}</text><text x={530} y={158} fill={amber}>{b[1].value}</text><text x={530} y={182} fill="var(--muted)">简化过程符号</text>
      {b[1].active && <Dot x={384} y={56 + 149 * moving} color={amber}/>}<text x={384} y={234} textAnchor="middle">MOS · 工作区 / 输出响应见数值读数</text></>;
  } else if (demo.kind === 'pair') {
    scene = <><path d="M200,42 V108 H400 V180 M600,42 V108 H400" stroke={wire} strokeWidth={2} fill="none"/><path d="M200,42 V108 H400 M600,42 V108 H400" stroke={teal} strokeWidth={2} fill="none"/><path d="M200,42 V108" stroke={teal} strokeWidth={2 + 10 * clamp(b[0].level)}/><path d="M600,42 V108" stroke={amber} strokeWidth={2 + 10 * clamp(b[2].level)}/><Box b={b[0]} x={80} y={130} width={200}/><Box b={b[2]} x={520} y={130} width={200} color={amber}/><circle cx={400} cy={184} r={29} fill="var(--canvas)" stroke={teal}/><text x={400} y={189} textAnchor="middle">Itail</text><text x={400} y={235} textAnchor="middle">{b[1].value}</text><Dot x={200} y={42 + moving * 66}/><Dot x={600} y={42 + moving * 66} color={amber}/></>;
  } else if (demo.kind === 'opamp') {
    scene = <>{b.map((v, i) => { const y = 86 + i * 116, color = motionColors[i]; return <g key={i}><text x={10} y={y + 5} fill={color}>{v.label}</text><path d={`M125,${y} H185 M235,${y} H340 M390,${y} H560 M560,${y} V${y - 45} H470 M460,${y - 45} H${i ? 315 : 255} M${i ? 270 : 255},${y - 45} H255 V${y}`} stroke={color} strokeWidth={1.5} fill="none"/><path d={`M185,${y - 25} L235,${y} L185,${y + 25} Z M340,${y - 25} L390,${y} L340,${y + 25} Z`} fill="var(--canvas)" stroke={color}/><path d={`M460,${y - 55} V${y - 35} M470,${y - 55} V${y - 35}`} stroke={color} strokeWidth={3}/><text x={465} y={y - 61} textAnchor="middle" fill={color}>Cc</text>{i === 1 && <><rect x={270} y={y - 58} width={45} height={26} rx={3} fill="var(--canvas)" stroke={color}/><text x={292} y={y - 40} textAnchor="middle" fill={color}>iB</text></>}
      <Cap x={560} y={y + 45} level={v.level} label=""/><text x={666} y={y - 4} textAnchor="middle" fill={color}>{v.value}</text><text x={666} y={y + 18} textAnchor="middle">归一化输出</text><Dot x={560 - 285 * ((progress * 8) % 1)} y={y - 45} color={color}/></g>; })}</>;
  } else if (demo.kind === 'dac') {
    scene = <><path d="M72,65 H730 M72,180 H730" fill="none" stroke={wire} strokeWidth={2}/><text x={400} y={35} textAnchor="middle" fill={amber}>上板相连 · 输出由各组电荷守恒决定</text>{b.map((v, i) => { const x = 90 + i * 89; return <g key={i}><path d={`M${x},65 V100 M${x},112 V180`} fill="none" stroke={v.level ? amber : wire}/><path d={`M${x - 21},100 H${x + 21} M${x - 21},112 H${x + 21}`} stroke={v.level ? amber : wire} strokeWidth={3}/><text x={x} y={88} textAnchor="middle" fill={v.active ? teal : 'var(--muted)'}>{v.label}</text><text x={x} y={141} textAnchor="middle">{v.value}</text><text x={x} y={211} textAnchor="middle" fill={v.level ? amber : 'var(--muted)'}>{v.active ? v.level ? 'VREF' : 'GND' : '待接入'}</text></g>; })}</>;
  } else if (demo.kind === 'cmfb') {
    const phase = frame.phase;
    scene = <><Box b={b[0]} x={30} y={30} width={190}/><Box b={b[1]} x={30} y={135} width={190} color={amber}/><path d="M220,64 H264 M336,64 H415 V116 H530 M220,169 H264 M336,169 H415 V116" fill="none" stroke={wire} strokeWidth={2}/><Switch x={300} y={64} closed={phase !== 0}/><Switch x={300} y={169} closed={phase !== 0}/><Box b={b[2]} x={530} y={82} width={235} color={blue}/><text x={420} y={43} textAnchor="middle" fill={teal}>{phase === 1 ? 'φ1 · 接参考预充' : phase === 2 ? 'φ2 · 接两输出感测' : '死区 · 两支路断开'}</text><text x={420} y={220} textAnchor="middle">电容匹配时差模抵消 → 共模偏置 → 共模对象</text><text x={645} y={182} textAnchor="middle" fill={blue}>{b[3].label}：{b[3].value}</text>
      {phase !== 0 && <><Dot x={230 + moving * 180} y={64}/><Dot x={230 + moving * 180} y={169} color={amber}/></>}{phase === 2 && <Dot x={415 + moving * 108} y={116} color={blue}/>}</>;
  } else if (demo.kind === 'charge') {
    const phase = frame.phase;
    scene = <><text x={125} y={40} textAnchor="middle" fill={teal}>{phase === 1 ? 'φ1 接通' : 'φ1 断开'}</text><text x={665} y={40} textAnchor="middle" fill={amber}>{phase === 2 ? 'φ2 接通' : 'φ2 断开'}</text><path d="M60,105 H204 M276,105 H350 M470,105 H524 M596,105 H740" stroke={wire} strokeWidth={2} fill="none"/><Switch x={240} y={105} closed={phase === 1}/><Box x={350} y={71} width={120} b={{ label: b[1].label, value: b[1].value, level: b[1].level, active: phase !== 0 }}/><Switch x={560} y={105} closed={phase === 2}/><Box b={b[0]} x={30} y={148} width={210}/><Box b={b[2]} x={550} y={148} width={220} color={amber}/><text x={410} y={223} textAnchor="middle">{phase === 1 ? '参考 / 输入 → 感测电容' : phase === 2 ? '感测电容 → 保持 / 反馈节点' : '非重叠死区：全部断开'}</text>{phase === 1 && <Dot x={80 + moving * 300} y={105}/>} {phase === 2 && <Dot x={440 + moving * 280} y={105} color={amber}/>}</>;
  } else if (demo.kind === 'sram') {
    scene = <><path d="M80,30 V240 M720,30 V240 M80,125 H116 M188,125 H260 V60 H335 M395,60 H540 V125 H612 M684,125 H720 M540,125 V190 H465 M405,190 H260 V125" stroke={wire} strokeWidth={2} fill="none"/><Switch x={152} y={125} closed={frame.phase === 2}/><Switch x={648} y={125} closed={frame.phase === 2}/><path d="M335,35 L385,60 L335,85 Z M465,165 L415,190 L465,215 Z" stroke={teal} fill="var(--canvas)"/><circle cx={390} cy={60} r={5} fill="var(--canvas)" stroke={teal}/><circle cx={410} cy={190} r={5} fill="var(--canvas)" stroke={teal}/><circle cx={260} cy={125} r={3} fill={teal}/><circle cx={540} cy={125} r={3} fill={amber}/>
      <text x={80} y={18} textAnchor="middle" fill={blue}>BL {b[0].value}</text><text x={720} y={18} textAnchor="middle" fill={blue}>BLB {b[3].value}</text><text x={400} y={117} textAnchor="middle" fill={amber}>WL {b[4].value}</text><text x={400} y={139} textAnchor="middle">{frame.phase === 2 ? '访问管导通' : '访问管关断'}</text><Box b={b[1]} x={230} y={241} width={150}/><Box b={b[2]} x={420} y={241} width={150} color={amber}/><rect x={77} y={240 - 210 * clamp(b[0].level)} width={6} height={210 * clamp(b[0].level)} fill={blue}/><rect x={717} y={240 - 210 * clamp(b[3].level)} width={6} height={210 * clamp(b[3].level)} fill={blue}/>
      {frame.phase === 2 && <><Dot x={190 + moving * 65} y={125}/><Dot x={550 + moving * 60} y={125} color={amber}/></>}</>;
  } else {
    scene = <FlowScene demo={demo} frame={frame} progress={progress}/>;
  }
  return <div className="motion-canvas" role="region" aria-label="动画过程图，可横向查看" tabIndex={0}><svg viewBox={`0 0 800 ${demo.kind === 'opamp' ? 340 : demo.kind === 'sram' ? 320 : 260}`} role="img" aria-label={demo.title + '过程示意图'}><g className="motion-scene" fill="var(--text)">{scene}</g></svg></div>;
}
