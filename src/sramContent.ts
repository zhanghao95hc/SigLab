import type { LessonContent } from './content.ts';
import type { DeepLesson } from './deepContent.ts';
import { sramSources } from './sram.ts';
import { sramVariationReferences } from './sramVariation.ts';

export const sramLesson: LessonContent = {
  title: '存储器与 SRAM', subtitle: '从 6T 双稳态单元到读写位线，再把 ADC 数据存下来。', group: '存储器电路', number: '13',
  model: '6T 数值模型 · 单元/辅助 MOS SPICE · PVT 与局部失配 · 阵列逻辑模型',
  goal: '理解 6T 保持与读写取舍，能搭建测试平台、解释波形，并用 PVT 与失配统计检验静态裕量、读写延迟和待机漏电。',
  prediction: '保持上拉、下拉尺寸不变，增大访问 NMOS 的 WPG，通常怎样影响读扰动与写入能力？',
  answers: ['读扰动增大，写入更容易', '读扰动减小，写入更困难', '读写都没有变化'], correct: 0,
  explanation: '更强的访问管将预充位线更紧地连接到存储节点，读时低节点更易被抬高；写时又能更有效地对抗上拉 PMOS。最终是否成功还取决于电源、脉宽、下拉尺寸和位线负载。',
  tasks: [
    '点击 6 个 MOS，核对交叉耦合、两根位线和公共字线。依次选择保持、读、写，比较 Q / QB 与 BL / BLB。',
    '保存默认对照。增大 WPG，检查读低节点峰值；再增强 WPU，观察反向写入是否失败。用 WPD / WPG 和 βPG / βPU 解释取舍。',
    '把位线电容从 100 fF 增至 500 fF，比较达到 ΔVsense 所需时间；缩短 tWL，寻找尚未建立足够差分的条件。',
    '对照保持和读偏置的蝴蝶曲线，说明 SNM 的定义与本页动态扰动指标的区别；运行 6T MOS SPICE 并查看减半步长与仿真日志。',
    '在“PVT 与失配仿真”中先比较工艺角，再固定条件改变失配样本。复现读写失败或余量最小的样本，检查波形。',
    '按仿真手册载入读写成功/失败案例，拖动波形游标；运行主 SPICE 的控制时序、位线差分与供电电流视图。',
    '分别运行 MOS 预充、三态写驱动和感测器。比较仅均衡、两种写极性、零差分、早使能及输入管 VTH 偏差，解释独立实验的边界。',
    '到“完整列联合仿真”运行一次写后读。在 SAE 使能时检查 BL 与 BLB 的差值，再核对感测输出与最终存储值。',
    '在“阵列与缓存”的 4 字 × 4 位逻辑阵列中读写一个字，再到“一键验收与测量”核对 2×2 管级阵列的四个地址。最后算出保存 1024 个 16 位样本所需的字节数。',
  ],
  theory: [
    { title: '先区分存储机制', text: 'SRAM 使用有源反馈构成双稳态，在供电期间无需周期刷新；断电会丢失普通 SRAM 中的数据。DRAM 以电容电荷保存位，需要刷新；Flash 等非易失存储器以不同的器件机制保存数据。触发器适合控制与少量寄存器，SRAM 阵列通过共享译码、位线和外围电路提高容量效率。' },
    { title: '6T：两个 CMOS 反相器加两个访问管', text: 'MPQ/MNQ 的输出为 Q，栅极共同接 QB；MPB/MNB 的输出为 QB，栅极共同接 Q。MAL/MAR 由同一根 WL 控制，分别把 Q、QB 接到 BL、BLB。每个单元存 1 bit，Q 与 QB 在有效状态下互补；不能把它误当成两个独立存储位。', formula: String.raw`Q=\overline{Q_B},\qquad Q_B=\overline{Q}` },
    { title: '保持：反馈如何恢复小扰动', text: 'WL 为低时，访问管关断。在稳定状态，原低节点的小幅抬升仍不足以使对侧反相器翻转，导通的下拉管使它恢复；高节点的小幅下降由上拉管恢复。两个反相器传输曲线的中间交点是亚稳点，正反馈在该点附近会放大失衡。静态不刷新不等于零功耗，真实器件存在漏电。', formula: String.raw`V_Q=F(V_{QB}),\qquad V_{QB}=F(V_Q)` },
    { title: '读：先预充，再让单元产生小差分', text: '先把 BL 与 BLB 预充到 VDD，并做均衡；关闭预充后再升高 WL。存 0 的一侧通过访问管和下拉管释放位线电荷，另一侧大致保持高电平。等两根位线的压差达到感测门限，再使能感测放大器，最后关闭 WL 并恢复预充。感测时不必等待位线放到 0 V。', formula: String.raw`t_{BL}\approx\frac{C_{BL}\,\Delta V_{sense}}{I_{read}}` },
    { title: '读扰动和 cell ratio', text: '低存储节点并非理想地：预充位线通过访问 NMOS 向它注入电流，下拉 NMOS 需要把它拉低。这里 cell ratio 明确定义为同 L 下 WPD/WPG；增大它通常降低读扰动，但也增加面积和节点寄生。真实工艺中的“强弱”应比较电流与模型，不能只比较版图宽度。', formula: String.raw`CR=\frac{(W/L)_{PD}}{(W/L)_{PG}},\qquad I_{PG}(V_Q)=I_{PD}(V_Q)` },
    { title: '写：让外部驱动暂时战胜反馈', text: '先将 BL / BLB 驱动成互补的目标电平，再升高 WL。写 0 时访问管先将原高节点拉低，对侧节点再由反馈再生升高；WL 关闭后应仍保持新值。访问管需能对抗上拉 PMOS，同时脉冲必须足够长。写同一个值不会出现翻转延迟，页面对此显示“保持原值”。', formula: String.raw`\frac{\beta_{PG}}{\beta_{PU}}=\frac{K_n(W/L)_{PG}}{K_p(W/L)_{PU}}` },
    { title: 'SNM：蝴蝶图内接正方形', text: '断开一处反馈并扫描反相器输入，得到 VTC；将另一条 VTC 交换横纵坐标，叠加后得到蝴蝶图。保持 SNM 与读 SNM 分别对应 WL 关断和 WL/两根位线保持高电平的偏置，取两个叶瓣中较小的最大内接正方形边长。“SNM 提取”按相同电压尺度绘制两轴，在两个叶瓣中搜索正方形。读低节点峰值描述瞬态扰动，不能用 VM 减去该峰值代替 SNM。' },
    { title: '静态指标不能代替时序验收', text: 'SNM 描述指定偏置下的 DC 噪声容限，读脉冲是否翻转还与节点电容和扰动持续时间有关。写入可用位线扫描提取 write trip point，也可直接测动态写成功与最小脉宽；这些量的定义不同。设计挑战检查读差分达到门限的时间，以及 WL 关闭后写入值能否保持。' },
    { title: '阵列外围：读写共享的代价', text: '行译码器选择 WL，列复用器选择目标列，预充/均衡网络恢复位线，写驱动器施加互补数据，感测放大器放大小差分。访问同一行时，未写入的列可能处于半选条件，仍需检查读扰动。增加行数会增加位线负载；分段、局部位线和 banking 用面积换速度。' },
    { title: '预充与均衡：恢复共模、清除旧差分', text: '典型高电平预充网络用两只 PMOS 分别连接 VDD 与 BL/BLB，第三只 PMOS 跨接两根位线。PREb 低时导通，升高后释放。均衡只把电荷重新分配，不能自行把两根位线都充到 VDD；相等负载且初值不同，仅均衡的理想终点是初值平均。真实建立时间受导通电阻、阈值、位线电容和时钟边沿共同影响。辅助实验提供完整三管与仅均衡两种条件。', formula: String.raw`V_{eq}=\frac{C_{BL}V_{BL,0}+C_{BLB}V_{BLB,0}}{C_{BL}+C_{BLB}}` },
    { title: '三态写驱动：输出高阻也有意义', text: '一个 CMOS 三态反相器可由数据上拉/下拉管和串联使能管构成。双侧用互补数据和互补使能，驱动 BL/BLB 为互补目标值。WE=0 时上拉和下拉路径同时关闭，使读操作可以由存储单元产生小差分；“关闭写驱动”不等于把位线拉到 0。辅助网表展开八只 MOS，PMOS 宽度取基础宽度的两倍，外部理想源提供 WEb 与 DB。输出负载充放电成功不等于已战胜 6T 单元反馈。' },
    { title: '时钟锁存感测器：复位、差分放电、再生', text: '辅助九管教学电路包含两只输入 NMOS、一个 SAE 尾开关、四只交叉耦合再生管和两只输出复位 PMOS。SAE 低时输出 SA/SAB 复位为高；SAE 高后输入对产生不等放电，再生反馈将差异扩大。此电路 BLin 较高会使 SA 先下降，故 SA 低、SAB 高定义数据 1。复位时两个输出都高，不能把它解释为有效读出；真实存储器一般还要输出锁存。' },
    { title: 'SAE 应与输入建立协调', text: '使能过早时有效差分可能还没形成；过晚则增加访问延迟。这里输入差分在 0.8～0.82 ns 建立，测量截止固定为 SAE 起点后 0.5 ns，两个输出同时满足 0.2/0.8 VDD 才确认判决。零差分对称模型可能停在亚稳态；手动改变左输入管 VTH 可以观察偏向、错误或未决。单个 VTH 扰动不是 Monte Carlo，也不是完整输入等效失调提取。', formula: String.raw`t_{access}=t_{decode}+t_{WL}+t_{BL}+t_{SA}+t_{out}` },
    { title: '行译码、列复用与半选', text: '两位地址可通过各位真/反相组合生成四根 one-hot 字线，例如 WL0=EN·¬A1·¬A0；静态 CMOS 常用 NAND 后接反相/缓冲。译码毛刺可能短时打开错误行，因此地址稳定和时钟门控同样重要。列复用让多对位线共享感测器，却引入串联电阻、节点电容和切换干扰。同一 WL 下未写的列属于需要单独验收的半选条件；单元成功不能代表整行安全。' },
    { title: '测试平台：单元与外围逐层验证', text: '“6T 单元 SPICE”用 50 Ω 理想开关隔离外围影响。“辅助 MOS 电路”单独验证预充、写驱动和感测器，感测输入由电压源给定。“完整列联合仿真”将 26 只 MOS 接到同一对位线，感测器看到单元实际产生的差分。用它检查读扰动、写争用和使能时序，另行评估版图寄生与半选干扰。' },
    { title: '供电电流、能量与初始化', text: 'SPICE 的电压源电流以流入电源正端为正，显示时取 −I(VDD) 表示电源送出。对 VDD·I 积分得到规定窗口内的净供电能量；回灌时保留符号。不能只取峰值电流推导能量，也不能把一个电源的积分称作整片 SRAM 能量：输入/时钟理想源、初始化、真实漏电和外围负载都可能漏计。辅助实验积分 0～3 ns，显式初值的建立能量不包含在内。', formula: String.raw`E_{VDD}=\int_{t_0}^{t_1}V_{DD}(t)\,[-I(VDD,t)]\,dt` },
    { title: '仿真验收要保留失败和数值敏感性', text: '读、写、保持要覆盖两种数据极性。先看完整日志确认求解完成，再核对时序和最终状态；门限未达或判决未决要保留为空，不能补零当作零延迟。最大步长减半用于检查数值敏感性，真实工艺还需 VDD/温度/器件角、寄生与失配统计。最坏保持、读、写和感测条件不一定相同，半选与辅助电压可靠性也需分别验收。' },
    { title: '6T、8T 和低电压设计', text: '常见 8T 变体加入独立读端口，使读位线不直接扰动存储节点，代价是额外晶体管、布线和外围控制；具体拓扑并不唯一。先进工艺还需检查阈值失配、读写辅助、半选、保持最低电压、软错误与 ECC。一次对称 LEVEL 1 仿真不代表 PVT、Monte Carlo 或存储器宏的良率验收。' },
    { title: '接回采集链：容量、带宽和覆盖时间', text: 'SAR 输出码可以进入 SRAM 缓冲区，供数字处理或总线读取。要区分 ADC 有效位数与内存存储字长：12 位结果常按 16 位字保存。缓存深度决定可覆盖的采集时间；持续输出还必须满足平均消费带宽，不会因为容量足够就自动避免溢出。', formula: String.raw`B=\frac{D\,N_{store}}{8},\quad T_{buffer}=\frac{D}{f_s},\quad R_{write}=\frac{f_sN_{store}}{8}` },
  ],
  assumptions: '6T 数值模型使用长沟道平方律，|VTH| = 0.4 V，Kn、Kp 分别为 200、100 μA/V²，L = 1 μm，Q 和 QB 各 10 fF。6T 单元 SPICE 使用 LEVEL 1、50 Ω 外围开关和 20 ps 边沿，不含感测器。完整列另含重叠电容，以 2 ps 和 1 ps 步长核对。PVT 与局部失配实验使用教学参数，统计结果仅适用于所选条件和样本，未经过真实 PDK 标定。',
  challenge: '在 WPG ≤ 1.5 μm 的访问管尺寸约束下，使读数据保持、低节点峰值低于 0.35 VDD、读差分在本次 tWL 内达到门限，并成功反向写入且保持。检查同时评估读和写，当前画布模式不会改变验收条件。',
  hint: '先保持 WPD=2、WPG=1、WPU=1 μm，初值 1、目标 0。读稳定性不足时增强下拉或减弱访问；写失败时减弱上拉、增强访问或延长 tWL。CBL 变大时，优先给位线更多建立时间。宽度变化在本页不自动增加节点寄生，解释速度时需保留此边界。',
  references: [
    ...sramVariationReferences,
    { title: 'CMOS VLSI Design · 4th · SRAM', author: 'Neil Weste / David Harris', chapter: '官方课程 Lecture 15：6T 单元、尺寸、预充、感测、译码、列复用与 FIFO', url: sramSources.harris },
    { title: 'EEC 116 Lecture 10 · Memories', author: 'Rajeevan Amirtharajah / Jeff Parkhurst', chapter: 'UC Davis：存储机制、阵列、SRAM 读写与静态噪声容限；配合 Rabaey 存储器章节', url: sramSources.davis },
    { title: 'ngspice User Manual', author: 'ngspice project', chapter: '初始条件 .IC/.NODESET、TRAN/UIC、DC、PWL 与数据输出命令；以当前安装版本为准', url: 'https://ngspice.sourceforge.io/docs/ngspice-manual.pdf' },
  ],
};
export const sramDeepLesson: DeepLesson = {
  axes: [['pd', '下拉宽度', 'μm'], ['pg', '访问宽度', 'μm'], ['cbl', '位线电容', 'fF']],
  scope: '对称 6T 平方律模型；读、写从同一初值分别开始。请先让初值与写入值相反。Q/QB 电容固定，读门限时间不含译码、感测和输出延迟。',
  experiment: '扫描 WPG，比较读低节点峰值和反向写入延迟；写失败点保持未确认。再扫描 CBL，检查读差分建立时间；不能把读稳定性和可写性合并为一个“强管更好”的结论。',
  topics: [
    { title: '由电流平衡得到反相器翻转点', steps: ['在 VM 附近假定两管均饱和且 Vout=Vin=VM。', '令 βn(VM−VTn)² = βp(VDD−VM−|VTp|)²。', '开平方并求 VM，检查它位于两个阈值之间；读负载存在时需重新求解 VTC。'], equation: [
      String.raw`V_M=\frac{\sqrt{\beta_p}(V_{\mathrm{DD}}-|V_{Tp}|)+\sqrt{\beta_n}V_{Tn}}{\sqrt{\beta_n}+\sqrt{\beta_p}}`,
    ], example: 'WPD=2、WPU=1 μm，Kn=200、Kp=100 μA/V²，VDD=1.8 V，|VT|=0.4 V → βn/βp=4，VM≈0.733 V。', boundary: 'VM 是反相器翻转点，不是 SRAM 的 SNM，也不能单独证明整个读脉冲安全。' },
    { title: '读节点分压：访问管与下拉管竞争', steps: ['位线和字线都高时，访问管向原低节点供给电流。', '对近似固定的对侧高节点，联立 IPG=IPD，得到初始最坏读偏置下的低节点抬升。', '完整瞬态中位线逐渐下降，两个存储节点也相互反馈，必须同时积分四个节点。'], equation: [
      String.raw`C_Q\frac{\mathrm{d} V_Q}{\mathrm{d} t}=I_{\mathrm{PU}}-I_{\mathrm{PD}}+I_{\mathrm{PG}}`,
      String.raw`C_{\mathrm{BL}}\frac{\mathrm{d} V_{\mathrm{BL}}}{\mathrm{d} t}=-I_{\mathrm{PG}}\quad\text{预充释放后}`,
    ], example: 'WPG 加大一倍时，不能只按“读取电流加倍、延迟减半”估算：Qlow 同时升高，反馈、工作区与电流都会改变。', boundary: '本页瞬态峰值使用完整积分向量；静态 VTC 的位线固定在 VDD，是另一组测试条件。' },
    { title: '从位线电荷推到感测时间', steps: ['需要释放的电荷为 CBL·ΔVsense。', '将最初读电流近似为常数，得到一阶时间估算。', '与完整动态门限到达比较；位线摆幅较大时电流变化明显，常数电流近似会失准。'], equation: [
      String.raw`t_{\mathrm{BL}}\approx\frac{C_{\mathrm{BL}}\,\Delta V_{\mathrm{sense}}}{I_{\mathrm{read}}}`,
      String.raw`\begin{aligned}t_{\mathrm{access}}&=t_{\text{译码}}+t_{\text{字线建立}}+t_{\text{位线建立}}\\&\quad +t_{\text{感测}}+t_{\text{输出}}\end{aligned}`,
    ], example: '假设读电流恒定为 50 μA，100 fF 位线建立 50 mV 差分约需 0.1 ns。默认 6T 动态模型用器件电流逐步积分，读门限时间约 0.037 ns。两者采用的电流不同。', boundary: '主六管实验不含译码、感测和输出驱动；辅助感测器是独立实验。门限 ΔVsense 是规定值，不是提取到的感测器灵敏度。' },
    { title: '缓存应同时满足容量与平均速率', steps: ['先确定每个 ADC 结果实际占用的存储字长。', '把采样率乘以存储字长得到写入速率；用深度除以采样率得到覆盖时间。', '若读取端长期更慢，有限深度只能推迟溢出；实际 FIFO 还需满空判断和跨时钟域同步。'], equation: [
      String.raw`100\,\mathrm{kS/s}\times16\,\mathrm{bit/sample}=200\,\mathrm{kB/s}`,
      String.raw`\frac{1024\,\mathrm{samples}}{100\,\mathrm{kS/s}}=10.24\,\mathrm{ms}`,
    ], example: '1024 个 16 位字需要 2048 B，即 2 KiB；即使 ADC 有效位数为 12，按 16 位存储也不能用 1536 B 来估算该缓存。', boundary: '容量计算不包含 ECC、地址、对齐元数据或双缓冲；逻辑阵列不代表模拟单元阵列已完成验证。' },
  ],
  questions: [
    ['为什么不能无限增大访问管来加速？', '访问管既承担写入又参与读取；变强可能增加读低节点扰动。还会增加真实位线/WL 电容，本页没有自动加入这些寄生。'],
    ['读 SNM 和动态读低节点峰值为什么不是同一个数？', '前者在固定偏置下通过 DC 曲线和内接正方形定义，后者依赖初值、脉冲、节点/位线电容与完整瞬态。'],
    ['SRAM 静态保持是否意味着掉电也保留？', '静态指供电期间无需刷新；普通 SRAM 是易失性存储器。非易失保持需要其他器件或备份机制。'],
  ],
};
