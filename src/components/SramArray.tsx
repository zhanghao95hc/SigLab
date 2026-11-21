import { useSessionState } from '../useSessionState';
import { useState } from 'react';

export function SramArray() {
  const [words, setWords] = useSessionState("SramArray:SramArray:words", [10, 5, 3, 12]), [address, setAddress] = useSessionState("SramArray:SramArray:address", 0), [column, setColumn] = useSessionState("SramArray:SramArray:column", 3), [data, setData] = useSessionState("SramArray:SramArray:data", 9), [read, setRead] = useSessionState<number | null>("SramArray:SramArray:read", null), [message, setMessage] = useSessionState("SramArray:SramArray:message", '');
  const [rate, setRate] = useSessionState("SramArray:SramArray:rate", 100), [depth, setDepth] = useSessionState("SramArray:SramArray:depth", 1024);
  const binary = (n: number) => n.toString(2).padStart(4, '0');
  function select(row: number, bit = column) { setAddress(row); setColumn(bit); setRead(null); setMessage(''); }
  return <section className="panel sram-array" id="sram-array" tabIndex={-1} aria-label="SRAM 阵列与采集缓存"><div className="panel-title"><h2>从单元到阵列，再到 ADC 缓存</h2><span className="region">逻辑 / 容量模型</span></div>
    <p className="unit-summary">4 字 × 4 位示教阵列：行译码器只激活一个 WL，每列有一对位线。点击存储位选中地址与列；“写入当前字”一次写 4 bit，“读取当前字”锁存读出结果。</p>
    <div className="table-scroll"><table aria-label="4 字乘 4 位 SRAM 阵列"><thead><tr><th>行 / 字线</th>{[3, 2, 1, 0].map(bit => <th key={bit}>BL{bit} / BLB{bit}</th>)}</tr></thead><tbody>{words.map((word, row) => <tr key={row} className={row === address ? 'current-row' : ''}><td><button aria-pressed={row === address} onClick={() => select(row)}>地址 {row} · WL{row}</button></td>{[3, 2, 1, 0].map(bit => <td key={bit}><button className={row === address && bit === column ? 'sram-selected-bit' : ''} aria-label={`查看地址 ${row} 的 bit${bit}`} aria-pressed={row === address && bit === column} onClick={() => select(row, bit)}>{(word >> bit) & 1}</button></td>)}</tr>)}</tbody></table></div>
    <div className="sram-array-actions"><label>写入数据<select aria-label="阵列写入数据" value={data} onChange={e => setData(Number(e.target.value))}>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i}>{binary(i)} · {i}</option>)}</select></label><button onClick={() => { setWords(v => v.map((word, row) => row === address ? data : word)); setRead(null); setMessage(`地址 ${address} 已写入 ${binary(data)}`); }}>写入当前字</button><button onClick={() => { setRead(words[address]); setMessage(`地址 ${address} 读出 ${binary(words[address])}`); }}>读取当前字</button></div>
    <output className="sram-readout mono" aria-label="阵列读出">地址 {address} · 选中 bit{column} · 读出 {read === null ? '等待读取' : '0b' + binary(read)}</output>{message && <p className="success-line" role="status">{message}</p>}
    <p className="notice">阵列仅模拟地址与数据操作，不调用上方 6T 模型，也不仿真译码延迟、半选、列复用或感测器。刷新恢复示教数据；实验记录保存上方器件参数与笔记。</p>
    <h3>12 位 SAR → 16 位存储字 → SRAM 缓存</h3><div className="sram-array-actions"><label>采样率<select aria-label="缓存采样率" value={rate} onChange={e => setRate(Number(e.target.value))}>{[100, 500, 1000].map(v => <option value={v} key={v}>{v} kS/s</option>)}</select></label><label>缓存深度<select aria-label="缓存深度" value={depth} onChange={e => setDepth(Number(e.target.value))}>{[256, 1024, 4096].map(v => <option value={v} key={v}>{v} 个 16 位字</option>)}</select></label></div>
    <div className="metrics"><div><span>有效数据 / 存储字</span><strong>12 / 16 bit</strong></div><div><span>实际容量</span><strong>{(depth * 2 / 1024).toFixed(2)} KiB</strong></div><div><span>采集覆盖时间</span><strong>{(depth / rate).toFixed(3)} ms</strong></div><div><span>最低平均写入带宽</span><strong>{rate * 2} kB/s</strong></div></div>
    <p className="plot-note">单通道、无压缩、无 ECC、无额外元数据。KiB = 1024 B，kB/s = 1000 B/s。若消费速率持续低于写入速率，缓存最终仍会溢出；真实 FIFO 还需要满空判断和时钟域处理。</p>
  </section>;
}
