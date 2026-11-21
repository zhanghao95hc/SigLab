import type { measureSramArray } from '../sramArrayWorkbench';

export function WorkbenchSramReadout({ samples, stale }: { samples: ReturnType<typeof measureSramArray>; stale: boolean }) {
 if (!samples.length) return null;
 const bit = (value: number | null | undefined) => value ?? '—';
 return <section className="sch-panel sch-sram-readout" aria-label="SRAM 阵列时序验收">
  <h2>SRAM 阵列时序验收</h2>
  {stale && <p className="sch-warning">以下为所选快照。重新运行可查看当前电路的结果。</p>}
  <p>按默认 10 ns 时序读数。写后在列电源恢复时检查 Q/QB，读后在锁存保持期检查 DOUT。同时核对本拍开始时已正确存储的其他单元是否保持原值。</p>
  <div className="sch-measure-scroll" tabIndex={0} role="region" aria-label="逐地址写入与回读数据">
   <table><thead><tr>{['拍','操作','地址','预期','Q','DOUT','读扰峰值 mV','感测前 ΔBL mV','WL V','选中 CVDD V','其他已写单元','结果'].map(title=><th key={title}>{title}</th>)}</tr></thead>
    <tbody>{samples.map(sample=><tr key={sample.cycle} data-sram-cycle={sample.cycle}>
     <td>{sample.cycle}</td><td>{sample.read?'读':'写'}</td><td>{sample.address}</td><td>{bit(sample.target)}</td><td>{bit(sample.stored)}</td>
     <td>{bit(sample.output)}</td><td>{sample.disturbance===null?'—':(sample.disturbance*1000).toFixed(1)}</td><td>{sample.delta===null?'—':(sample.delta*1000).toFixed(1)}</td>
     <td>{sample.wl.toFixed(3)}</td><td>{sample.cvdd.toFixed(3)}</td><td>{sample.checkedCells===0?'—':sample.retained?'保持':'有改变'}</td>
     <td className={sample.passed?'sch-pass':'sch-error'}>{sample.passed?'通过':'未通过'}</td>
    </tr>)}</tbody>
   </table>
  </div>
  <p>读扰峰值取读窗口内预期为低的存储节点。此表在每拍 3.55 ns 处取样 SBL−SBLB，位于时序源 SP 上升前。「波形与指标」的窗口跟踪感放实际 SAE 边沿，取样时刻会随逻辑延迟移动。</p>
 </section>;
}
