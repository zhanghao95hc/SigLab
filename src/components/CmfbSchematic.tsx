import { cmfbParameters } from '../cmfb';
import type { CmfbConfig } from '../cmfb';
const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)';
export function CmfbSchematic({ phase, c }: { phase: number; c: CmfbConfig }) {
  const { cp, cn } = cmfbParameters(c);
  const sw = (x: number, y: number, which: number, id: string) => <g key={id} stroke={phase === which ? orange : green} strokeWidth="2" fill="none"><line x1={x - 27} x2={x - 13} y1={y} y2={y}/><line x1={x + 13} x2={x + 27} y1={y} y2={y}/><circle cx={x - 13} cy={y} r="2"/><circle cx={x + 13} cy={y} r="2"/><line x1={x - 11} y1={y} x2={x + 11} y2={phase === which ? y : y - 10}/><text x={x} y={y - 22} textAnchor="middle" fill={phase === which ? orange : green} stroke="none">{id} · φ{which}</text></g>;
  return <div className="cmfb-canvas" role="region" aria-label="SC-CMFB 电路画布" tabIndex={0}><svg className="cmfb-schematic" viewBox="0 0 820 400" role="img" aria-label="SC-CMFB 双感测电容与保持电容开关级原理图">
    {[{ x: 220, index: 1, out: 'Vout+', cap: cp, label: 'Cs+' }, { x: 600, index: 5, out: 'Vout−', cap: cn, label: 'Cs−' }].map(b => <g key={b.label}>
      <g stroke={green} strokeWidth="2" fill="none"><path d={`M${b.x - 140},110 H${b.x - 97} M${b.x - 43},110 H${b.x} V160 M${b.x},170 V230 H${b.x - 43} M${b.x - 97},230 H${b.x - 140} M${b.x},110 H${b.x + 43} M${b.x + 97},110 H${b.x + 140} M${b.x},230 H${b.x + 43} M${b.x + 97},230 H${b.x + 140} V300`}/><line x1={b.x - 19} x2={b.x + 19} y1="160" y2="160"/><line x1={b.x - 19} x2={b.x + 19} y1="170" y2="170"/></g>
      {sw(b.x - 70, 110, 1, 'S' + b.index)}{sw(b.x - 70, 230, 1, 'S' + (b.index + 1))}{sw(b.x + 70, 110, 2, 'S' + (b.index + 2))}{sw(b.x + 70, 230, 2, 'S' + (b.index + 3))}
      <g fill={green}><circle cx={b.x} cy="110" r="3"/><circle cx={b.x} cy="230" r="3"/><text x={b.x - 140} y="74" textAnchor="middle">VCMref</text><text x={b.x + 140} y="74" textAnchor="middle">{b.out}</text><text x={b.x - 140} y="260" textAnchor="middle">Vbias</text><text x={b.x + 30} y="163">{b.label}</text><text x={b.x + 30} y="184">{b.cap.toFixed(2)} pF</text></g>
    </g>)}
    <g stroke={green} strokeWidth="2" fill="none"><path d="M360,300 H740 M540,300 V328 M540,338 V374 H620"/><line x1="519" x2="561" y1="328" y2="328"/><line x1="519" x2="561" y1="338" y2="338"/></g><g fill={green}><circle cx="540" cy="300" r="3"/><text x="393" y="287">Vfb → 共模偏置控制端</text><text x="576" y="337">Ch + Cp</text><text x="576" y="355">{(c.holdPf + c.parasiticPf).toFixed(2)} pF</text><text x="630" y="379">Vbias = 0.65 V</text><text x="410" y="30" textAnchor="middle">{phase === 1 ? 'φ1：两只 Cs 预充到 VCMref − Vbias；Ch 保持 Vfb' : phase === 2 ? 'φ2：感测两输出平均值，与 Ch 共享电荷' : '非重叠死区：八个开关全部断开'}</text></g>
  </svg></div>;
}
