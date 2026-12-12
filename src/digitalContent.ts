import type { LessonContent } from './content.ts';
import type { DeepLesson } from './deepContent.ts';
export const digitalLesson:LessonContent={
  title:'数字 CMOS 电路',subtitle:'把逻辑值还原成电压、电流和时间，再连接 SAR 控制与 SRAM 缓存。',group:'数字集成电路',number:'14',
  model:'逻辑与 RC 估算 · 寄存器时序预算 · CMOS 门 MOS SPICE',
  goal:'理解静态 CMOS、组合与时序逻辑，能测量门延迟、分析功耗与 setup/hold，并逐拍解释 SAR 控制流程。',
  prediction:'正时钟偏斜表示捕获时钟比发射时钟更晚到达。只增加这个偏斜，通常怎样影响 setup 和 hold 裕量？',
  answers:['setup 裕量增加，hold 裕量减小','setup 与 hold 裕量都增加','setup 裕量减小，hold 裕量增加'],correct:0,
  explanation:'捕获沿后移，为上一拍数据提供更多建立时间，同时要求这一拍的新数据更晚才到达。两种约束必须同时检查。',
  tasks:[
    '切换反相器、NAND、NOR，逐行点击真值表；选择 MOS 核对 D/G/S/B 与串并联关系。',
    '保存默认对照，扫描负载、宽度比或电源，比较 RC 延迟与外接负载动态功耗；解释哪些寄生尚未计入。',
    '对三种门运行 SPICE，核对 sensitizing 输入、50% 传播延迟、10%～90% 边沿与供电电流；下载网表和完整日志。',
    '先增加最大路径延迟制造 setup 违例，再增加正偏斜观察 hold 恶化；说明为何降低时钟频率不能修复 hold。',
    '逐拍运行 SAR 控制状态机，检查八次比较、DONE 与 STORE 的单拍 WE；改变 Vin，解释结果码。',
    '阅读毛刺、亚稳态与 CDC，区分两级同步器、脉冲握手与多位总线的处理方法。',
  ],
  theory:[
    {title:'数字抽象来自模拟电压',text:'逻辑 0/1 是接收器对电压范围的解释。输入处于阈值间的禁区时，不能保证输出；信号还必须满足稳定时间。数字仿真中的 X 表示未知或冲突，不是物理上的第三种稳定电压。'},
    {title:'CMOS 反相器与静态电流',text:'输入低时 PMOS 导通、NMOS 截止，输出充到高；输入高时相反。有效稳态理想无 VDD 到地通路，转换期间两管可同时导通。真实漏电、栅电流和寄生仍耗能，不能把 CMOS 称为零功耗。'},
    {title:'VTC 与噪声容限',text:'扫描输入得到 VTC。VIL、VIH 常按传输曲线斜率等于 −1 的两个点定义，再结合规定的 VOL、VOH 求噪声容限。VM 是 Vin=Vout 的翻转点，VM=VDD/2 不意味着动态上升和下降必然对称。本页展示数值 VTC，不自动宣称提取了噪声容限。',formula:String.raw`NM_L=V_{IL}-V_{OL},\qquad NM_H=V_{OH}-V_{IH}`},
    {title:'NAND / NOR：上拉和下拉互为对偶',text:'NAND 的 NMOS 串联、PMOS 并联；NOR 相反。下拉网络在输出为 0 的输入组合导通，上拉网络实现其互补条件。稳态两网不应同时导通，也不能同时断开。输入排列还会影响内部节点电荷与延迟。',formula:String.raw`Y_{NAND}=\overline{AB},\qquad Y_{NOR}=\overline{A+B}`},
    {title:'组合模块：MUX、译码与加法',text:'MUX 选择数据；one-hot 译码选择一个字线；半加器用异或产生和、与产生进位。全加器增加输入进位，串行进位延迟随位数累积。控制信号应先稳定，再允许存储阵列访问；地址变化时的组合译码可能产生毛刺。',formula:String.raw`Y_{MUX}=\bar S A+SB,\qquad S_{FA}=A\oplus B\oplus C_{in}`},
    {title:'传输门与三态',text:'NMOS 传高电平会受阈值限制，PMOS 传低电平也有类似问题；并联 CMOS 传输门使用互补控制扩展摆幅。三态输出的 Z 意味驱动器释放节点，节点电压取决于其他驱动、负载电荷与漏电；两个强驱动相反电平会争用。SRAM 写驱动章节可直接验证禁用后的高阻。'},
    {title:'传播延迟、边沿与串联代价',text:'tPHL 是输入上升到输出下降的两次 50% 交越之差，tPLH 反之；输出边沿常用 10% 与 90% 交越。页面 RC 估算采用理想阶跃和等效导通电阻，串联管简单叠加；SPICE 则包含有限输入边沿与内部节点电容，两者不应被要求完全重合。',formula:String.raw`t_{p}\approx\ln(2)R_{eq}C_L,\qquad t_{10\to90}\approx\ln(9)R_{eq}C_L`},
    {title:'尺寸、扇出与逻辑努力',text:'增宽可以降低本级电阻，同时增加输入与扩散电容，驱动前级可能更慢。逻辑努力将门形状、负载扇出和寄生延迟分开，多级缓冲应考虑整条路径。本页显式 CL 不会随尺寸自动变化，因而不能据此得出越宽越好的全路径结论。',formula:String.raw`d=gh+p,\qquad h=C_{out}/C_{in}`},
    {title:'动态功耗：计数口径先说清',text:'这里 α 定义为每周期的平均 0→1 次数。一次从 0 充至 VDD，理想电源供能 C·VDD²，其中一半最终储存在电容，另一半在上拉通路损耗；放电时储能再耗散。本页估算只覆盖 CL，不含输入、内部节点、时钟树、短路和漏电。',formula:String.raw`P_{CL}=\alpha_{0\to1}C_LV_{DD}^2f,\qquad E_{supply,0\to1}=C_LV_{DD}^2`},
    {title:'毛刺与低功耗控制',text:'不同路径延迟会让逻辑上应不变的节点短暂翻转，增加活动率，甚至误触发异步控制。组合逻辑输出应在捕获前稳定。时钟门控应使用防毛刺结构或标准单元，不能把任意组合使能直接与时钟相与；复位释放也有时序约束。'},
    {title:'锁存器和触发器',text:'锁存器在有效电平透明，触发器在有效边沿采样。传输门加反相器可构成静态锁存；两级相反相位锁存可组成主从触发器。Q 在边沿后仍需 clock-to-Q 延迟。本页预算用给定的标准单元时间常数，没有实现 MOS 触发器或提取其 setup/hold。'},
    {title:'setup 与 hold 必须同时满足',text:'设偏斜 s=捕获时钟到达−发射时钟到达，正值表示捕获更晚。setup 使用最大路径延迟与下一捕获沿，hold 使用最小路径延迟与同次捕获沿。本页分别扣除 0.05 ns 不确定度，固定 tCQmax=0.15、tCQmin=0.06、tsetup=0.12、thold=0.08 ns。',formula:String.raw`T+s\ge t_{CQ,max}+t_{pd}+t_{setup}+u,\qquad t_{CQ,min}+t_{cd}\ge s+t_{hold}+u`},
    {title:'亚稳态与跨时钟域',text:'违反采样窗口可能使寄存器进入亚稳态，结果与恢复时间不能由普通布尔模型确定。两级同步器给单比特电平更多恢复时间，降低传播风险但不保证概率为零；窄脉冲需要握手或脉冲展宽，多位一致性通常使用握手或异步 FIFO。不能给每位各放两级就保证同一字同时到达。'},
    {title:'SAR 控制与缓存协议',text:'控制器保存已判定位，先设置试探码并等待 DAC 建立，再采比较器。完成后结果寄存器保持稳定，向 SRAM 发出地址、数据和写使能。“SAR 数字控制”中先采样，每位用 SETTLE、COMPARE 两拍，最后依次进入 DONE 和 STORE。8 位转换从 SAMPLE 到 STORE 共 19 拍，不计 IDLE。“架构资源与约束”采用每位一拍的简化假设，两处的时钟预算不同。此处固定 ready = 1，比较器采用理想判据。'},
    {title:'验证从功能走向时序与物理',text:'先验证真值表与状态迁移，再用带延迟波形、断言和 STA 检查接口，关键单元用 SPICE 测量。进一步需标准单元表征、PVT/负载/输入斜率扫描、CDC/RDC 检查、综合与布局布线、寄生提取、IR drop 和 DRC/LVS。本教程不把单门 LEVEL 1 实验当作这些流程的替代。'},
  ],
  assumptions:'RC 模型：Kn=200、Kp=100 μA/V²，|VTH|=0.4 V，L=1 μm。MOS SPICE 额外 λ=0.02 V⁻¹，串联内部节点 5 fF；没有 PDK、体效应、真实寄生或噪声。逻辑、时序预算、SAR 状态机与门级 SPICE 相互独立。',
  challenge:'要求阶跃 RC 最坏门延迟 ≤ 0.25 ns，外接负载功耗 ≤ 30 μW，setup 裕量 ≥ 0.10 ns，hold 裕量 ≥ 0.05 ns。达标后到“数字门管级 SPICE”对照两种边沿的传播延迟。',
  hint:'先降低 CL 或适当增宽以改善门延迟。降低频率有利于 setup 和功耗，无法改变 hold；正偏斜有利于 setup，却会减小 hold 裕量。',
  references:[
    {title:'CMOS VLSI Design · 4th / E158',author:'Neil Weste / David Harris',chapter:'静态 CMOS、逻辑努力、功耗、组合与时序电路；按主题阅读',url:'https://pages.hmc.edu/harris/class/e158/'},
    {title:'6.012 Lecture 14 · CMOS inverter',author:'MIT OCW / Jesús del Alamo',chapter:'CMOS 反相器、噪声容限、传播延迟与动态功耗',url:'https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2005/resources/lec14/'},
    {title:'ngspice User’s Manual',author:'ngspice project',chapter:'PWL、DC 与 transient 分析、向量输出；以安装版本为准',url:'https://ngspice.sourceforge.io/docs/ngspice-manual.pdf'},
  ],
};
export const digitalDeepLesson:DeepLesson={
  axes:[['load','输出负载','fF'],['ratio','宽度比',''],['vdd','电源','V'],['skew','捕获时钟偏斜','ns']],
  scope:'阶跃等效 RC、CL 动态功耗与固定标准单元时序预算；不包含真实触发器表征。',
  experiment:'固定其他参数扫描 CL，比较延迟与动态功耗。再扫描 skew：setup 与 hold 向相反方向变化。载入扫描点后单独运行门级 SPICE。',
  topics:[
    {title:'从充放电方程得到延迟',steps:['以导通网络替换成等效电阻，输出仅保留 CL。','下降响应为 VDD·exp(−t/RC)，上升响应为 VDD·(1−exp(−t/RC))。','在 VDD/2 处解 t；用 10%/90% 的两时刻之差求边沿。'],equation: [
      String.raw`t_p=\ln(2)\,RC`,
      String.raw`t_{r/f}=\ln(9)\,RC\quad(10\%\leftrightarrow90\%)`,
    ],example:'默认反相器 Rn=Rp≈1.786 kΩ、CL=50 fF，阶跃 tp≈0.0619 ns。',boundary:'忽略输入斜率、非线性电阻、内部电荷与尺寸寄生；真实 SPICE 延迟另测。'},
    {title:'从电源电荷区分能量和功率',steps:['完整充电从电源取走 Q=C·VDD。','电源供能 VDD·Q，电容最终储能为其一半。','用每秒 0→1 次数 αf 乘单次供能。'],equation: [
      String.raw`E_{\mathrm{source}}=C V_{\mathrm{DD}}^2`,
      String.raw`E_{\mathrm{stored}}=\frac{1}{2}C V_{\mathrm{DD}}^2`,
      String.raw`P=\frac{\alpha C V_{\mathrm{DD}}^2}{T}`,
    ],example:'50 fF、1.8 V 的一次完整充电为 0.162 pJ；α=0.25、T=2 ns → 20.25 μW。',boundary:'SPICE 的 0～10 ns 总电源积分包含有限边沿短路与内部节点，且固定只激励一次脉冲；不随活动率和预算时钟周期重放。'},
    {title:'把最早和最晚到达分开',steps:['上一拍数据最晚到达为 tCQmax+tpd，必须早于下一捕获沿的 setup 截止。','本拍新数据最早到达为 tCQmin+tcd，必须晚于同次捕获沿的 hold 截止。','分别扣除不确定度；减慢时钟只改变第一条约束。'],equation: [
      String.raw`S_{\mathrm{setup}}=T+s-u-t_{\mathrm{CQ,max}}-t_{\mathrm{pd}}-t_{\mathrm{setup}}`,
      String.raw`S_{\mathrm{hold}}=t_{\mathrm{CQ,min}}+t_{\mathrm{cd}}-s-u-t_{\mathrm{hold}}`,
    ],example:'默认 setup 裕量 0.68 ns、hold 裕量 0.13 ns。s 增至 0.2 ns 后分别变成 0.88、−0.07 ns。',boundary:'单条同频单周期路径，不含多周期、锁存器借时或实际时钟树；负裕量表示约束违例，不确定具体错误码或亚稳概率。'},
  ],
  questions:[['降低频率能否修复 hold？','不能。hold 与同次时钟沿和最短路径有关，需增加最短路径延迟或调整偏斜等。'],['增宽门后负载功耗没变，是否说明面积没有功耗代价？','本页 CL 固定，未随尺寸增加栅和扩散寄生；必须把前级和内部节点的电荷成本补上。'],['两级同步器能否保证 8 位 ADC 数据一致？','不能直接逐位同步多位总线；应在数据稳定期间握手，或用正确实现的异步 FIFO。']],
};
