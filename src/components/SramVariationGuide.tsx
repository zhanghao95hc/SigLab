import { variationMetrics } from '../sramVariation';
import '../advanced-lessons.css';

export default function SramVariationGuide() {
  return <section id="sram-variation-guide" className="advanced-lesson" aria-label="SRAM PVT 与失配原理">
    <header><span className="region">PVT / LOCAL MISMATCH</span><h2>PVT 与局部失配怎样影响 SRAM</h2><p>全局变化改变整个单元的器件强弱和速度，局部失配改变左右两半的相对强弱。同一单元可能易于写 0，却在相同脉宽下写不进 1。</p></header>
    <dl className="advanced-reading">
      <div><dt>工艺角 P</dt><dd>第一字母表示 NMOS，第二字母表示 PMOS。FS（快 N、慢 P）通常让访问 NMOS 更容易战胜上拉；SF 可能使写入更困难。读低节点同时受访问管和下拉管影响，应从波形检查二者的竞争。</dd></div>
      <div><dt>供电 V</dt><dd>降低 VDD 会缩小电压余量和器件过驱动，通常使读差分变慢、保持与读 SNM 变小。静态写翻转点和给定脉宽能否写入要分别测量。</dd></div>
      <div><dt>温度 T</dt><dd>温度同时改变迁移率与阈值，延迟趋势取决于供电和工作点。亚阈值电流对温度和阈值呈强依赖，可对比冷热角的待机漏电。</dd></div>
      <div><dt>局部失配</dt><dd>固定 PVT，给每只 MOS 独立抽取 Δ|Vt| 与电流因子偏差。模型按 1/√(WL) 缩放单管标准差，以 1 μm² 为参考。等尺寸的独立一对器件，其差值标准差是单管的 √2 倍。</dd></div>
      <div><dt>先角落，再抽样</dt><dd>先扫五个工艺角、三档供电和三档温度，为每个指标找差角。再在相关角落运行带种子的 Monte Carlo，比较分布和两个存储方向。小样本的通过比例只描述本批结果。</dd></div>
    </dl>
    <div className="table-scroll"><table aria-label="PVT 与失配对 SRAM 性能的影响">
      <thead><tr><th>性能</th><th>看全局 PVT</th><th>看局部失配</th></tr></thead>
      <tbody>
        <tr><td>保持 SNM</td><td>低 VDD 压缩双稳态余量。快慢管比例改变反相器翻转点。</td><td>左右翻转点错开，先看更小的蝴蝶叶瓣。</td></tr>
        <tr><td>读 SNM、读扰动</td><td>同时看下拉和访问管。读扰动增大时，应核对读后是否保留原位。</td><td>若低侧访问管偏强、下拉偏弱，该侧更易被预充位线抬高。</td></tr>
        <tr><td>静态写翻转、动态写延迟</td><td>上拉变强或访问管变弱时，写低侧通常要拉得更低。有限脉宽内还要等正反馈翻转。</td><td>比较 0→1 与 1→0。一个方向通过不能覆盖另一个方向。</td></tr>
        <tr><td>读门限延迟</td><td>位线负载一定时，放电电流变小会推迟达到感测门限。</td><td>两侧有效放电电流不同，按更慢的读方向预算。</td></tr>
        <tr><td>待机漏电</td><td>高温、较低阈值通常使亚阈值漏电增加。</td><td>局部低阈值器件可主导尾部，换一个存储值会改变关断器件。</td></tr>
      </tbody>
    </table></div>
    <details><summary>逐项查看 SPICE 夹具和测量定义</summary><dl className="advanced-reading">{variationMetrics.map(m =>
      <div key={m.key}><dt>{m.label}</dt><dd>{m.method}</dd></div>)}</dl></details>
    <p className="notice">本实验使用教学 LEVEL=1 工艺角与独立失配。漏电在独立保持夹具用显式亚阈值支路估算。延迟从单元字线计时，实际阵列还需计入译码、感测放大器、外围失配与互连。</p>
  </section>;
}
