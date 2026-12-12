import type { LessonId } from './courseSchema';
import { sramDeepLesson } from './sramContent.ts';
import { digitalDeepLesson } from './digitalContent.ts';
import { foldedDeep } from './foldedContent.ts';

export type DeepTopic = { title: string; steps: string[]; equation: string[]; example: string; boundary: string };
export type DeepLesson = { axes: [string, string, string][]; scope: string; experiment: string; topics: DeepTopic[]; questions: [string, string][] };
export const deepLessons: Record<LessonId, DeepLesson> = {
  folded: foldedDeep,
  sram: sramDeepLesson,
  digital: digitalDeepLesson,
  intro: {
    axes: [['r', '串联电阻', 'kΩ'], ['c', '滤波电容', 'pF'], ['measure', '观测时刻', 'μs']], scope: '无源线性 RC；AC、阶跃与建立残差采用同一时间常数。',
    experiment: '固定 R = 10 kΩ、观测时刻 = 1 μs、fin = 50 kHz。把 C 从 10 pF 扫到 70 pF，找出同时满足残差 ≤ 0.5% 和增益 ≥ −0.915 dB 的点。增益门限换算自 20 log₁₀(0.9)。',
    topics: [
      { title: '从节点方程连接 AC 与瞬态', steps: ['先规定电容初值为 0 V，写出电阻电流等于电容电流。', '拉普拉斯变换得到一个极点；用 s = jω 得到幅度与相位。', '阶跃的最终值由 DC 决定，接近最终值的速度由同一个极点决定。'], equation: [
        String.raw`RC\frac{\mathrm{d}v_o}{\mathrm{d}t}+v_o=v_i`,
        String.raw`H(s)=\frac{1}{1+sRC}`,
        String.raw`v_o(t)=A\left(1-e^{-t/(RC)}\right)`,
      ], example: 'R = 10 kΩ、C = 100 pF → τ = 1 μs、fc = 159.15 kHz。t = τ 时只建立到 63.21%，仍有 36.79% 残差。', boundary: '此处为无源线性电路。含运放的电路必须另查压摆率、输出限幅和环路稳定性，不能只沿用 RC 指数。' },
      { title: '由 ADC 精度反推建立时间', steps: ['满幅阶跃误差除以满幅得到归一化残差。', '半 LSB 对 N 位 ADC 等于满幅的 2^(−N−1)。', '对指数残差取对数，将“精度”变成所需的时间常数个数。'], equation: [
        String.raw`e^{-t/\tau}\le 2^{-(N+1)}`,
        String.raw`t\ge (N+1)\,\tau\ln 2`,
      ], example: '12 位、满幅阶跃、半 LSB 要求约 9.01τ。若只有 1 μs 可采集，τ 必须 ≤ 111 ns。', boundary: '若实际阶跃小于满幅，可按阶跃幅度缩短时间；采样与开关电容单元的误差指标特意采用最坏满幅阶跃。' },
      { title: '滤波与驱动并非同一个目标', steps: ['增加 C 会降低高频干扰，也会增加驱动器每次转换需要供应的电荷。', 'RC 抗混叠滤波器需结合信号带宽与阻带衰减，单个极点通常无法同时满足很陡的过渡带。', '先设定允许信号衰减，再检查采集时间，最后把开关 Ron 与源电阻一起计入。'], equation: [
        String.raw`|H(j\omega)|=\frac{1}{\sqrt{1+(f/f_c)^2}}`,
        String.raw`\Delta Q=C\,\Delta V`,
      ], example: '课程默认 C = 100 pF，电路工作台的 RC 示例默认 C = 1 nF。两者均为 10 kΩ，因此时间常数分别为 1 μs 和 10 μs，截止频率分别约为 159.15 kHz 和 15.92 kHz。', boundary: '本页没有驱动器电流上限、寄生电容或输入保护网络；SPICE 对照只核对这一个 RC。' },
    ], questions: [['AC 设置 1 V 输入是否说明真实电路可以输入任意大的信号？', 'AC 的 1 V 是小信号增益归一化。无源线性 RC 可以直接缩放，但有源器件需要先确认工作点和线性范围。'], ['为什么 12 位系统只等 5τ 不够？', '5τ 残差约 0.674%，约为 27.6 LSB；半 LSB 要求约 9.01τ。']],
  },
  device: {
    axes: [['vgs', '栅源电压', 'V'], ['vds', '漏源电压', 'V'], ['width', '宽度', 'μm']], scope: '长沟道平方律及沟道长度调制；不含弱反型、短沟道或工艺角。',
    experiment: '固定 VDS = 0.9 V，扫描 VGS，记录 gm/ID、本征增益和饱和余量。再把 VDS 降至 0.1 V，比较同一 VGS 下的工作区。载入选中的点，在电路实验中核对 ID。',
    topics: [
      { title: '工作区是每次小信号计算的前提', steps: ['定义 Vov = VGS−VTH，先判断是否导通。', '导通后比较 VDS 与 Vov：低于边界时进入三极管区。', 'gm 是固定 VDS 时对 VGS 的局部导数，gds 是固定 VGS 时对 VDS 的局部导数。'], equation: [
        String.raw`I_D=\frac{\beta V_{\mathrm{ov}}^2}{2}(1+\lambda V_{\mathrm{DS}})\quad\text{饱和区}`,
        String.raw`g_m=\beta V_{\mathrm{ov}}(1+\lambda V_{\mathrm{DS}})`,
        String.raw`g_{\mathrm{ds}}=\frac{\beta\lambda V_{\mathrm{ov}}^2}{2}`,
      ], example: 'W/L = 20、Vov = 0.2 V、λ = 0.04 V⁻¹、VDS = 0.9 V → ID ≈ 82.9 μA、gm ≈ 0.829 mS。', boundary: 'VDS−Vov 为负时，饱和公式失效。边界余量只是该模型的判据，不是实际 PDK 的安全裕量。' },
      { title: '跨导效率、功耗和面积的交换', steps: ['将 gm 除以 ID，消去 β，得到强反型下 2/Vov。', '固定电流降低 Vov 需要增加 W/L；固定宽度降低 Vov 则电流下降。', '更大的宽度一般带来更大的寄生电容，速度需同时考虑 gm 和总电容。'], equation: [
        String.raw`\frac{g_m}{I_D}\approx\frac{2}{V_{\mathrm{ov}}}`,
        String.raw`\frac{W}{L}\propto\frac{1}{V_{\mathrm{ov}}^2}\quad(I_D\text{ 固定})`,
      ], example: 'Vov 从 0.2 V 降至 0.1 V，强反型近似的 gm/ID 从 10 增至 20 V⁻¹；固定 ID 时宽长比约增至四倍。', boundary: '平方律在阈值附近不可靠。页面截止点的 gm/ID 显示未定义，不能把发散解释成无限能效。' },
      { title: '本征增益与输出电阻', steps: ['输出电阻取局部导数的倒数 ro = 1/gds。', '单管本征增益 gm·ro 只是上限线索；接入 RD 或有源负载后需要并联输出电阻。', '减小 λ 提高 ro，但本页 λ 是独立教学参数，不能等同于已完成的沟道长度设计。'], equation: [
        String.raw`A_i=\frac{g_m}{g_{\mathrm{ds}}}\approx\frac{2(1+\lambda V_{\mathrm{DS}})}{\lambda V_{\mathrm{ov}}}`,
        String.raw`A_v\approx-g_m(r_o\parallel R_L)`,
      ], example: 'λ = 0 时理想模型给出无穷大 ro；扫描表将本征增益标为未定义，而不是一个很大的有限数。', boundary: '本页不包含体效应、结电容和噪声。精确尺寸与工艺选择应使用真实模型曲线。' },
    ], questions: [['宽度增大是否必然提高 gm/ID？', '固定 VGS、VDS 时 gm 与 ID 同比例随宽度变化，所以此模型中 gm/ID 不变；固定电流重新偏置才是另一种比较。'], ['单管 gm/gds 能否直接作为放大器增益？', '不能。负载、其他器件输出电阻、反馈和工作区都会改变最终增益。']],
  },
  mos: {
    axes: [['vgs', '栅极偏置', 'V'], ['rd', '漏极电阻', 'kΩ'], ['cl', '负载电容', 'pF']], scope: '电阻负载共源级，1.8 V 电源，长沟道教学模型；扫描指标为局部线性近似。',
    experiment: '保持默认偏置，把 RD 从 10 kΩ 扫到 22 kΩ。找出饱和余量变负的位置，比较增益与带宽。分别载入一个正余量点和一个负余量点，到“SPICE 验证”核对工作区。',
    topics: [
      { title: '联立负载线求工作点', steps: ['电阻电流为 (VDD−VD)/RD；它必须与晶体管电流相等。', '不能先用饱和电流算 VD，再无条件认为管子仍然饱和。', '工作点求解后再判断 VD≥Vov，并在该点计算局部增益。'], equation: [
        String.raw`\frac{V_{\mathrm{DD}}-V_D}{R_D}=I_D(V_{\mathrm{GS}},V_D)`,
        String.raw`A_v=-\frac{g_m}{1/R_D+g_{\mathrm{ds}}}`,
      ], example: '默认偏置下，RD 为 10、14、22 kΩ 时，VD 依次约为 0.969、0.651、0.148 V，|Av| 约为 8.05、11.00、2.32 V/V。最后一点的 VD 已低于 VOV = 0.20 V。', boundary: '扫描表中负余量点仍可显示局部增益，但不能当成满足饱和设计要求的候选点。' },
      { title: '增益、带宽和寄生电容', steps: ['输出等效电阻为 RD∥ro，负载电容在输出形成极点。', '提高电阻通常提高低频增益，同时降低单极点带宽。', '真实共源级还存在 Cgd 的 Miller 放大及输入极点，必要时从管级 AC 中检查。'], equation: [
        String.raw`f_{-3\,\mathrm{dB}}\approx\frac{1}{2\pi(R_D\parallel r_o)C_L}`,
        String.raw`|A_v|\,f_{-3\,\mathrm{dB}}\approx\frac{g_m}{2\pi C_L}`,
      ], example: '固定工作点、CL 加倍时，单极点带宽约减半；但改变 RD 会连带改变工作点，不能简单按固定 ro 缩放。', boundary: '这里的增益带宽关系仅对应单极点模型；不是两级运放的单位增益频率公式。' },
      { title: '由波形定位大信号失真', steps: ['先从 DC 传输曲线找出上下限，再选择输入摆幅。', '小信号增益只描述局部斜率；较大输入会同时改变 gm、gds 和工作区。', '分别记录静态工作点、峰值失真和削顶，避免只用一个增益数评价。'], equation: [
        String.raw`\Delta v_o\approx A_v\,\Delta v_i\quad\text{仅局部成立}`,
        String.raw`V_{\mathrm{ov}}\le V_D\le V_{\mathrm{DD}}\quad\text{饱和区}`,
      ], example: '即使静态 VD≥Vov，输入正半周也可能把 VD 拉至三极管区。将幅度从 10 mV 增至 100 mV 后检查两个半周。', boundary: '页面的行为波形与 MOS SPICE 拥有各自明确的建模边界；以管级运行结果检查非线性。' },
    ], questions: [['为什么提高 RD 后增益反而下降？', 'RD 改变负载线与静态 VD。器件进入三极管区时 gds 大幅上升，局部输出电阻下降。'], ['工作点在饱和区是否就保证整个波形线性？', '不能。必须检查输入整个摆幅对应的工作区，以及增益随输入的变化。']],
  },
  bias: {
    axes: [['tail', '尾电流', 'μA'], ['ov', '平衡过驱动', 'V'], ['mismatch', '镜像比例误差', '%']], scope: '理想尾电流、平方律差分对及镜像比例误差；未含尾管有限 ro 与随机阈值失配。',
    experiment: '扫描镜像误差，读出输入平衡修正。再固定尾电流与输入共模，扫描 Vov，比较差分跨导和尾管余量。这里只检查输入共模下限。',
    topics: [
      { title: '电流转向与差分跨导', steps: ['平衡时两支路各承受 Itail/2，共享源节点随输入共模移动。', '对差分输入施加 ±vd/2；差分电流的斜率为每只输入管的 gm。', '大差分输入使一边接近截止，电流转向受总尾电流限制。'], equation: [
        String.raw`\beta=\frac{I_{\mathrm{tail}}}{V_{\mathrm{ov}}^2}`,
        String.raw`\left.\frac{\mathrm{d}(I_1-I_2)}{\mathrm{d}v_d}\right|_{v_d=0}=\frac{I_{\mathrm{tail}}}{V_{\mathrm{ov}}}`,
        String.raw`I_1+I_2=I_{\mathrm{tail}}`,
      ], example: 'Itail = 50 μA、Vov = 0.2 V → 差分跨导约 250 μS；理想完全转向边界 |vd| = √2Vov ≈ 283 mV。', boundary: '页面左右支路电流以输入均保持饱和为前提；尾管余量不足时该前提不成立。' },
      { title: '镜像误差如何变成输入失调', steps: ['镜像输出定义为 (1+δ)I1−I2，平衡时 δItail/2 留下残余电流。', '施加反向差分输入，用差分跨导抵消残余。', '小误差可做一阶估算；页面使用非线性电流方程求精确零点。'], equation: [
        String.raw`V_{\mathrm{os}}\approx-\frac{\delta I_{\mathrm{tail}}}{2g_m}=-\frac{\delta V_{\mathrm{ov}}}{2}\quad(\delta\text{ 取小数})`,
      ], example: 'δ = +3%、Vov = 0.2 V → Vos 约 −3 mV。符号取左输入减右输入，正镜像误差需要负修正。', boundary: '这不是阈值随机失配模型；不能据此推导芯片良率或用一次种子替代 Monte Carlo。' },
      { title: '共模范围与尾管余量', steps: ['输入源节点约为 VCM−VTH−Vov。', '尾电流源至少需要一定 VDS 才能维持近似恒流。', '增大输入 Vov 消耗余量；降低 Vov 可能需要更大器件，形成面积与速度权衡。'], equation: [
        String.raw`V_{\mathrm{tail}}\approx V_{\mathrm{CM}}-V_{\mathrm{TH}}-V_{\mathrm{ov}}`,
        String.raw`\text{尾管余量}\approx V_{\mathrm{tail}}-V_{\mathrm{DSsat,tail}}`,
      ], example: 'VCM = 1 V、VTH = 0.45 V、Vov = 0.2 V、尾管要求 0.15 V → 余量 0.2 V。', boundary: '本页只检查下端尾管余量。实际输入共模上限还需要检查输入管和上端有源负载。' },
    ], questions: [['提高尾电流是否总能解决失调？', '镜像比例误差的一阶失调在固定 Vov 时约为 −δVov/2，尾电流会抵消；增加电流不必然减小此失调。'], ['差模反馈可以固定全差分输出共模吗？', '不能。差模反馈约束两输出之差；输出之和需要独立共模反馈，见全差分折叠共源共栅与采样单元。']],
  },
  opamp: {
    axes: [['cc', '补偿电容', 'pF'], ['cl', '负载电容', 'pF'], ['gmb', '缓冲跨导', 'mS']], scope: '本扫描使用 gm-R-C 宏模型。“管级补偿扫描”另用 MOS 电路，尺寸、激励与数值精度需单独核对。',
    experiment: '分别选择普通 Miller 与 Ahuja，扫描同一 Cc 范围，导出两组结果。关注 PM、速度与建立时间的共同变化，再挑选同样的 Cc、CL 做 MOS 交叉验证。',
    topics: [
      { title: '从返回比到相位裕度', steps: ['先确认负反馈方向，规定低频返回比为正。', '在 |T(jω)| = 1 处读取展开后的相位，而不是在任意频点相减。', 'PM 是该工作点的小信号局部判断，仍须检查多次交越、闭环极点和瞬态。'], equation: [
        String.raw`|T(j\omega_u)|=1`,
        String.raw`\mathrm{PM}=180^\circ+\arg T(j\omega_u)`,
        String.raw`1+T(s)=0\quad\text{闭环极点条件}`,
      ], example: '两个电路若低频增益相同，单位增益频率也相近，额外极点或右半平面零点仍可造成完全不同的振铃。', boundary: '不把“PM 大于某阈值”当成完整稳定性证明。MOS 工作台保留返回比、闭环极点与真实瞬态分别核对。' },
      { title: '普通 Miller 的前馈零点与 Ahuja 电流缓冲', steps: ['普通 Miller 的 Cc 同时产生极点分裂与从第一级到输出的前馈电流。', '前馈电流与第二级跨导电流抵消，形成右半平面零点，进一步消耗相位。', 'Ahuja 用低阻电流缓冲节点传送补偿电流；有限 gmB 引入自己的零极点与偏置、余量代价。'], equation: [
        String.raw`\text{普通 Miller}\quad f_{z,\mathrm{RHP}}\approx\frac{g_{m2}}{2\pi C_c}`,
        String.raw`\text{Ahuja}\quad R_{\mathrm{in},B}\approx\frac{1}{g_{mB}}`,
      ], example: 'Cc 增大一般降低交越频率，也会降低 Miller 右半平面零点频率；Ahuja 的收益依赖缓冲极点是否足够远。', boundary: 'Ahuja 并非永远更快、更稳定。缓冲管截止、低 gmB、负载变化或偏置余量不足都可能抵消优势。' },
      { title: '小信号建立与压摆率分开验收', steps: ['小扰动由闭环极点与阻尼主导；大扰动还受可用充放电电流限制。', '分别改变步幅与上升沿，观察建立误差是否随幅度线性缩放。', '以 ADC 的绝对电压误差带判定建立，并确认整个后续窗口持续留在误差带内。'], equation: [
        String.raw`\mathrm{SR}\approx\frac{I_{\mathrm{available}}}{C_{\mathrm{effective}}}`,
        String.raw`\frac{\mathrm{LSB}}{2}=\frac{V_{\mathrm{FS}}}{2^{N+1}}`,
      ], example: '12 位、1 V 满量程的半 LSB 约 122 μV。若输出阶跃为 1 V，2% 对应 20 mV。若阶跃仅 10 mV，2% 对应 200 μV，仍大于半 LSB。', boundary: '宏模型的 2% 阈值随输出阶跃幅度变化。MOS 采集预算的半 LSB 由 ADC 满量程和位数决定。' },
    ], questions: [['Ahuja 的缓冲器是不是电压跟随器？', '此处是电流缓冲补偿：低阻节点吸收位移电流并送回高阻第一级。不能将其等同于单位增益电压缓冲。'], ['为什么小信号稳定的运放，大阶跃仍可能不满足 ADC 建立？', '压摆、输出限幅、管子退出饱和、非线性恢复和有限误差带都会延长建立时间。']],
  },
  noise: {
    axes: [['bw', '积分上限', 'kHz'], ['amplitude', '输入幅度', 'mV'], ['cubic', '三阶系数', 'V⁻²']], scope: '输入参考白噪声 + 1/f 积分及静态三阶非线性；频带下限固定 10 Hz。',
    experiment: '扫描输入幅度：先找到噪声主导区域，再找到失真主导区域。保持同一带宽比较 SNDR，解释为何最大输入幅度不一定最优。',
    topics: [
      { title: '密度必须积分后才能放入预算', steps: ['噪声密度的单位为 V/√Hz，功率谱密度为 V²/Hz。', '在明确的频带内积分功率，再开平方得到 RMS。', '不相关噪声源按方差相加；输入参考与输出参考必须统一增益。'], equation: [
        String.raw`\sigma_{\mathrm{in}}^2=e_n^2\left[(B-f_L)+f_c\ln\frac{B}{f_L}\right]`,
        String.raw`\sigma_{\mathrm{total}}=\sqrt{\sum_i\sigma_i^2}\quad\text{噪声源不相关}`,
      ], example: '纯白噪声 10 nV/√Hz 积分至约 100 kHz，RMS 约 3.16 μV；带宽四倍时 RMS 约两倍。', boundary: '本页用矩形积分窗。真实单极点低通的白噪声等效带宽为 πfc/2，不能直接以 fc 代替。' },
      { title: '三次非线性同时改变基波与三次谐波', steps: ['令输出为 G(x−a3x³)，代入正弦并展开 sin³。', '基波幅度受到压缩，同时产生三次谐波。', '用各自 RMS 或峰值的一致比值计算 THD；SNDR 还须把随机噪声加进去。'], equation: [
        String.raw`A_1=GA\left(1-\frac{3a_3 A^2}{4}\right)`,
        String.raw`A_3=\frac{G a_3 A^3}{4}`,
        String.raw`\mathrm{SNDR}_{\mathrm{dB}}=10\log_{10}\frac{A_1^2}{2\sigma_{\mathrm{out}}^2+A_3^2}`,
      ], example: '小幅度时谐波很弱、SNDR 随输入增加；幅度继续增大，A3 按 A³ 增长，失真开始主导。', boundary: '静态三次模型没有带宽、记忆效应或削顶；失真很大时不应把模型外推成真实电路性能。' },
      { title: '为 ADC 分配噪声与失真余量', steps: ['把驱动器、采样、比较器与参考源都换算为同一输入端 RMS。', '独立随机误差可以平方和；确定性建立误差和失调要另列。', 'ENOB 由 SNDR 换算时需说明输入正弦幅度与满幅约定。'], equation: [
        String.raw`\sigma_q=\frac{\mathrm{LSB}}{\sqrt{12}}\quad\text{理想量化}`,
        String.raw`\mathrm{ENOB}=\frac{\mathrm{SNDR}_{\mathrm{dB}}-1.76}{6.02}`,
      ], example: '12 位、1 V 满幅 → LSB = 244.14 μV、量化 RMS ≈ 70.48 μV。前端噪声若也是 70.48 μV，总 RMS 约增至 √2 倍。', boundary: 'ENOB 不是对所有输入幅度都等同于静态分辨率。此处只能比较明确激励与带宽下的动态结果。' },
    ], questions: [['两个各 10 μV 的独立噪声源叠加是多少？', '约 14.14 μV RMS。若相关，则需要协方差；不能无条件平方和。'], ['降低输入幅度为何可能降低 SNDR？', '随机噪声底不随输入同比下降，小信号信噪比变差；失真虽减少，SNDR 仍可能下降。']],
  },
  sampling: {
    axes: [['cap', '采样电容', 'pF'], ['ron', '总采样电阻', 'kΩ'], ['duty', '采集占空比', '%']], scope: '扫描用冻结输入的 RC 递推计算满幅残差，用 300 K 下的 √(kT/Cs) 估算噪声。连续输入跟踪和开关电容共模反馈分别在独立实验中验证。',
    experiment: '固定采样速率 fs、总采样电阻 R 与占空比，扫描 Cs。观察满幅建立误差和噪声如何变化。再到“开关电容共模反馈”改变感测电容与保持电容的比例，检查偏置纹波。',
    topics: [
      { title: '采样电容的噪声下限与建立上限', steps: ['热噪声要求为 Cs 设定下限，Cs ≥ kT/σmax²。', '采集时间、总电阻与目标误差给出 Cs 上限。', '若上下限无交集，应降低电阻、增加采集时间或重新分配噪声预算，不能只增大电容。'], equation: [
        String.raw`\sigma_{kT/C}=\sqrt{\frac{kT}{C_s}}`,
        String.raw`\varepsilon_{\mathrm{LSB}}=2^N e^{-t_{\mathrm{acq}}/(RC_s)}`,
      ], example: '300 K、Cs = 10 pF → σ ≈ 20.35 μV。12 位满幅半 LSB 建立需要 tacq ≥ 9.01RCs。', boundary: '这里不含开关非线性、底板寄生及信号相关电荷注入。确定性 SPICE 不会自动生成 kT/C 随机噪声。' },
      { title: '电荷守恒、两相时钟与等效电阻', steps: ['φ1 将电容接到输入采入电荷；φ2 将它接到输出转移电荷。', '完整建立时每周期电荷差为 C(V1−V2)，乘采样率得到平均电流。', '两相非重叠防止输入输出短接，但减小可用于建立的相位时间。'], equation: [
        String.raw`I_{\mathrm{avg}}=f_s C(V_1-V_2)`,
        String.raw`R_{\mathrm{eq}}=\frac{1}{f_s C}`,
      ], example: 'C = 1 pF、fs = 1 MHz → 平均等效电阻 1 MΩ。它是低频平均关系，不能替代周期内的电流尖峰。', boundary: '等效电阻要求电荷充分建立且观察频率远低于时钟。有限 Ron、寄生与采样延迟需显式建模。' },
      { title: 'SC-CMFB 为什么需要独立一条环路', steps: ['定义 vo+ = vcm+vd/2、vo− = vcm−vd/2。差模反馈控制 vd，无法单独确定 vcm。', '用匹配电容对两输出求平均，定期对 VCMref 和 Vbias 预充电后刷新感测电压。', '感测偏差驱动尾管或有源负载，反馈极性必须使 vcm 回到参考；采样延迟带来独立稳定性问题。'], equation: [
        String.raw`v_{\mathrm{cm}}=\frac{v_{o+}+v_{o-}}{2}`,
        String.raw`u[n+1]=(1-\alpha)u[n]+\alpha\left(e[n]+\frac{\varepsilon v_d[n]}{2}\right)`,
      ], example: '两只感测电容不等时，差模信号不再完全抵消，转为偏置纹波。匹配、非重叠时钟和偏置保持电容都影响 CMFB。', boundary: '下方给出所选电路的电荷推导、闭环逐拍模型和开关级传感网络 SPICE。传感网络的验证不等于真实 OTA 共模环路已经稳定。' },
    ], questions: [['电容越大，ADC 采样就一定越准确吗？', '电容增大降低 kT/C，但增加 RC 建立时间与驱动电荷。如果采集时间固定，确定性误差可能反而变大。'], ['为何两输出反相变化仍会在 Vfb 看到信号？', '理想匹配感测电容只看输出平均值；失配、寄生不对称和时钟电荷可把差模信号耦合到 Vfb。']],
  },
  comparator: {
    axes: [['vdiff', '真实差分输入', 'mV'], ['offset', '输入参考失调', 'mV'], ['cref', '参考储能电容', 'pF']], scope: '简化再生指数模型及参考源 RC 恢复；不包含真实锁存器、kickback 或亚稳态概率。',
    experiment: '扫描 ΔVin 穿过 −Vos，对照延迟和有效输入的符号。再固定判决时限，扫描 Cref。表中参考残差取在设定时限处，即使比较器未决也能计算。',
    topics: [
      { title: '再生时间来自初始不平衡的放大', steps: ['先把输入与失调相加，得到真正用于再生的有效输入。', '前放固定增益 10、延迟 1 ns，其输出作为再生初始不平衡；指数再生放大至 ±0.5 V 判决阈值。', '有效输入趋近零时延迟增长；严格为零时本确定性模型不给出有限判决时间。'], equation: [
        String.raw`v_{\mathrm{eff}}=\Delta V_{\mathrm{in}}+V_{\mathrm{os}}`,
        String.raw`\begin{gathered}v_{\mathrm{eff}}\ne 0:\\t_{\mathrm{dec}}=1\,\mathrm{ns}+\tau\max\left(0,\ln\frac{0.5\,\mathrm{V}}{10|v_{\mathrm{eff}}|}\right)\end{gathered}`,
        String.raw`v_{\mathrm{eff}}=0\implies t_{\mathrm{dec}}=\infty`,
      ], example: '默认输入 +0.2 mV、失调 −0.5 mV，有效输入为 −0.3 mV。τ = 2 ns 时约需 11.23 ns。时限为 5 ns 时未决，延至 12 ns 后输出 0，符号仍然错误。', boundary: '快速并不等于正确。热噪声和亚稳态概率需要统计模型或真实瞬态噪声分析。' },
      { title: '参考源是每次逐位判决的一部分', steps: ['DAC 切换从参考电容抽取 ΔQ，先产生 ΔQ/Cref 的瞬时变化。', '有限 Rref 按指数恢复，时间常数为 RrefCref。', '将下次判决时的残余误差换算成 LSB，比只观察峰值更接近 SAR 需求。'], equation: [
        String.raw`\Delta V_{\mathrm{peak}}=\frac{\Delta Q}{C_{\mathrm{ref}}}`,
        String.raw`\Delta V(t)=\Delta V_{\mathrm{peak}}\,e^{-t/(R_{\mathrm{ref}}C_{\mathrm{ref}})}`,
      ], example: '10 位、1 V 满量程的半 LSB 约为 0.488 mV。50 fC 从 100 pF 抽走，初始压降 0.500 mV。经 1 kΩ 恢复 5 ns 后约余 0.476 mV，参考已达标，比较器仍可能未决。', boundary: '真实 DAC 各位抽取电荷不同，参考缓冲也可能非线性；本页是一次固定电荷事件。' },
      { title: '把比较器与 DAC 的时间预算联立', steps: ['每一位的时间要覆盖 DAC 建立、比较器再生和逻辑传播。', '靠近码边界时输入差更小，不能只用很大的测试差分输入评估速度。', '对错误判决、超时和参考误差分别标记，确定是哪种机制限制采样率。'], equation: [
        String.raw`T_{\mathrm{bit}}\ge t_{\mathrm{DAC}}+t_{\mathrm{compare}}+t_{\mathrm{logic}}`,
        String.raw`T_{\mathrm{conv}}\ge\sum_i T_{\mathrm{bit},i}+t_{\mathrm{acq}}`,
      ], example: '提高时钟可能让一次转换更快，也可能使低位判决尚未建立就被采样，动态 SNDR 随之下降。', boundary: '此页不把不同误差机械相加成统一概率；真实亚稳态率必须说明输入分布和观察时间。' },
    ], questions: [['延迟最短的点一定正确吗？', '不是。较大失调可能让有效输入很大但符号错误，快速输出错误结果。'], ['Cref 加倍是否使下次判决误差一定减半？', '瞬时峰值减半，但 RC 恢复时间加倍。固定等待时间时残余不保证减半。']],
  },
  dac: {
    axes: [['mismatch', '电容组相对失配', '%'], ['trim', 'MSB 权重修调', '%'], ['seed', '失配样本种子', '']], scope: '8 位二进制 CDAC、1 单位 dummy、固定种子的组权重失配；端点拟合 INL/DNL。',
    experiment: '固定种子扫描 MSB trim，找出最大 |INL| 最小的点，再检查最大 |DNL| 与关键进位。换一个种子复验，解释一次修调为何不能消除所有位误差。',
    topics: [
      { title: '电容比决定电压，不是绝对电容', steps: ['以电荷守恒求 top plate 电压：被接到 Vref 的权重之和除以总电容。', '总电容含 dummy，8 位理想权重总和为 256 单位。', '所有电容同比例增加时理想传输不变，但噪声、负载与建立时间会改变。'], equation: [
        String.raw`V_{\mathrm{DAC}}(D)=V_{\mathrm{ref}}\frac{\sum_i b_i C_i}{C_{\mathrm{dummy}}+\sum_i C_i}`,
      ], example: '理想 128:64:…:1 加 1 单位 dummy，满码 255 的输出为 255/256 Vref，不等于 Vref。', boundary: '首版不含底板寄生、开关序列或实际电容布局；组误差不等同于每个单位电容独立失配。' },
      { title: 'DNL、INL 与非单调', steps: ['先声明端点拟合 LSB：满码与零码电压差除以 255。', '相邻码步长减去一个端点 LSB 得到 DNL；累计偏离端点直线得到 INL。', '重点检查 01111111→10000000，MSB 与所有低位同时翻转。'], equation: [
        String.raw`\mathrm{DNL}[k]=\frac{V[k+1]-V[k]}{\mathrm{LSB}_{\mathrm{ep}}}-1`,
        String.raw`\mathrm{INL}[k]=\frac{V[k]-V[0]}{\mathrm{LSB}_{\mathrm{ep}}}-k`,
      ], example: 'DAC DNL≤−1 表示相邻码电压步长≤0，必须明确标记非正步长；这与 ADC 的缺码定义不能直接混为一谈。', boundary: '本页计算的是 DAC 电压传输。ADC 码宽与缺码还依赖比较阈值和转换过程。' },
      { title: '修调只解决被观察到的误差方向', steps: ['改变 MSB 权重会改变关键进位，也同时改变总电容与所有码的归一化。', '以完整 256 码传输重新计算指标，不能只看一个目标码。', '固定种子才能做前后因果对照；更换种子用于重复样本检验。'], equation: [
        String.raw`C_{\mathrm{MSB,new}}=C_{\mathrm{MSB}}(1+\mathrm{trim})\quad(\mathrm{trim}\text{ 取小数})`,
        String.raw`C_{\mathrm{total,new}}=C_{\mathrm{dummy}}+\sum_i C_{i,\mathrm{new}}`,
      ], example: '在一组样本里最优 MSB trim 可能降低 INL，但低位局部 DNL 仍然存在；两个指标需要一起验收。', boundary: '本扫描不是自动校准算法，也不是统计良率分析。种子序号是离散样本，不具有连续物理意义。' },
    ], questions: [['整体电容都增加 10% 会造成静态增益误差吗？', '若 dummy 与所有权重同时同比例增加，理想电容比不变；本页的组失配是相对变化。'], ['INL 很小是否保证单调？', '不能。需要检查每一个相邻码步长，尤其是关键进位；非正步长应单独报告。']],
  },
  sar: {
    axes: [['offset', '比较器失调', 'mV'], ['mismatch', '电容组失配', '%'], ['noise', '输入噪声', 'mV rms']], scope: '8 位 SAR 行为模型；固定种子、1024 点、100 kS/s 的相干正弦测试，不含管级动态建立。',
    experiment: '固定频率、幅度与种子，单独扫描输入噪声。检查动态 SNDR 变化而静态输出码保持不变。再将噪声归零，扫描权重失配，观察静态码是否也发生变化。',
    topics: [
      { title: '逐位试探是有状态的搜索', steps: ['采样保持使一次转换内输入近似不变，从 MSB 开始将当前试探位设为 1。', '比较 Vin+Vos 与当前 VDAC，保留或清除试探位。', '残差的符号用于当前判决；失配时权重不再严格二分，局部错误会影响后续路径。'], equation: [
        String.raw`\text{保留 } b_i\iff V_{\mathrm{in}}+V_{\mathrm{os}}\ge V_{\mathrm{DAC}}(D_{\mathrm{trial}})`,
        String.raw`\text{残差}=V_{\mathrm{in}}+V_{\mathrm{os}}-V_{\mathrm{DAC}}(D_{\mathrm{trial}})`,
      ], example: '理想 0.63 V 输入依次比较 0.5、0.75 等阈值，8 次判决结束。码转换边界附近的很小误差可能改变最终码。', boundary: '本单元保持输入理想，实际采集 RC 与参考恢复应结合采样与参考源单元的独立预算。' },
      { title: '相干采样保证 FFT 对照有意义', steps: ['选择 fin = kfs/NFFT，使 NFFT 个样本恰好覆盖 k 个输入周期。', '去掉 DC 与基波功率，其余频点作为噪声与失真功率。', '比较前后固定记录长度 NFFT、输入幅度、频带与种子，避免把泄漏当作器件噪声。'], equation: [
        String.raw`f_{\mathrm{in}}=\frac{k f_s}{N_{\mathrm{FFT}}}`,
        String.raw`\mathrm{SNDR}_{\mathrm{dB}}=10\log_{10}\frac{P_{\mathrm{fund}}}{\sum P_{\mathrm{other}}}`,
      ], example: 'NFFT = 1024、fs = 100 kS/s、k = 7，对应 fin ≈ 683.594 Hz。频率控件输入相干频点索引 k。', boundary: '相干时可用矩形窗；非相干测试需要窗口与增益/带宽修正。本页不把静态 Vin 控件当成 FFT 正弦幅度。' },
      { title: '静态偏移、非线性与随机误差分别诊断', steps: ['比较器固定失调主要移动转换阈值；接近边界或满幅时可能产生额外失真。', 'CDAC 失配改变位权，造成码相关误差与谐波。', '随机噪声抬高宽带噪声底，需用重复记录而非一次码值评价。'], equation: [
        String.raw`\mathrm{SNR}_{\mathrm{dB}}\approx 6.02N+1.76\quad\text{理想满幅正弦}`,
        String.raw`\mathrm{ENOB}=\frac{\mathrm{SNDR}_{\mathrm{dB}}-1.76}{6.02}`,
      ], example: '理想 8 位满幅正弦 SNR 约 49.92 dB；有限记录、输入幅度与量化相关性会使仿真值偏离这一近似。', boundary: '单次固定种子 FFT 便于重复，不提供置信区间，也不能代表芯片所有输入条件。' },
    ], questions: [['改变 Vin 后为何动态 FFT 可能不变？', 'Vin 控制逐位转换的静态输入；动态测试用独立的固定幅度相干正弦。两种实验激励不同。'], ['一个码的误差很小，能否说明 ENOB 高？', '不能。ENOB 是整段动态记录的 SNDR 换算，必须覆盖输入范围及频谱中的噪声与谐波。']],
  },
  architectures: {
    axes: [['bits', '目标分辨率', 'bit'], ['clock', '可用时钟', 'MHz'], ['rate', '目标采样速率', 'kS/s']], scope: 'Flash、SAR、两位一级 Pipeline 的结构与时序估算；能量由教学常数估算，单位为 pJ/次转换。',
    experiment: '固定资源预算与延迟要求，扫描位数。依次选三种架构比较约束；再提高时钟，说明哪些限制能改善、哪些比较器数量限制仍然存在。',
    topics: [
      { title: '分辨率对资源增长方式不同', steps: ['Flash 同时与所有阈值比较，需要约 2^N−1 个比较器。', 'SAR 复用一个比较器，代价是逐位判决的时间。', 'Pipeline 用多个阶段同时处理不同样本，资源增长与阶段数相关。'], equation: [
        String.raw`M_{\mathrm{Flash}}=2^N-1`,
        String.raw`M_{\mathrm{SAR}}=1`,
        String.raw`T_{\mathrm{conv,SAR}}=\frac{N+2}{f_{\mathrm{clk}}}`,
      ], example: '12 位 Flash 需要 4095 个比较器，12 位 SAR 仍为一个；但后者本页保留两个额外周期用于采集与控制。', boundary: '比较器数量不等于面积或功耗。DAC、残差放大器、参考源、数字校准与布线均未计入。' },
      { title: '吞吐率与延迟需要分别约束', steps: ['延迟描述某个输入样本经过多少时间才输出。', '吞吐率描述流水线灌满后相邻输出的间隔。', '推进一拍，跟踪同一个样本编号与不同级里的同时活动。'], equation: [
        String.raw`T_{\mathrm{lat,Pipeline}}\approx\frac{N_{\mathrm{stage}}}{f_{\mathrm{clk}}}`,
        String.raw`f_{\mathrm{s,max,Pipeline}}\approx f_{\mathrm{clk}}`,
      ], example: '6 级流水线在 10 MHz 下延迟约 0.6 μs，灌满后每 0.1 μs 可输出一个样本。', boundary: '这是假定每级都能在一个周期内完成的理想时序；真实残差放大建立可能成为速度限制。' },
      { title: '架构选型要把可行性与代价分开', steps: ['先检查比较器上限、延迟上限与目标采样率三条硬约束。', '只在满足所有硬约束的候选中比较功耗、面积与输入带宽。', '若没有可行候选，应修改系统约束或拓扑，而不是选择一个表面分数最低的失败项。'], equation: [
        String.raw`\text{可行}\iff\begin{cases}M\le M_{\mathrm{budget}}\\T_{\mathrm{lat}}\le T_{\max}\\ f_{\mathrm{s,max}}\ge f_{\mathrm{s,target}}\end{cases}`,
      ], example: '增加时钟可改善 SAR 延迟与吞吐率，但不能减少 Flash 的指数级比较器数量。', boundary: '资源表中的能量按每次转换估算，未计入完整的驱动、参考与数字电路开销。它不能代替实测 Walden FoM。' },
    ], questions: [['六级流水线是否每六拍才出一个结果？', '灌满后通常每拍一个，单样本延迟仍为六拍；吞吐与延迟是两个指标。'], ['提高时钟后所有架构约束是否都改善？', '时序估算改善，但器件建立、功耗和资源数量不一定改善。此模型仅计算结构时序。']],
  },
  delta: {
    axes: [['osr', '过采样比', ''], ['cap', '采集电容', 'pF'], ['acq', '采集时间', 'μs']], scope: '一阶 1 位 ΔΣ 逐拍模型 + 独立 12 位 SAR 采集链预算；两条分支各自计算，不混成一台 ADC。',
    experiment: '扫描 OSR 观察 ΔΣ 带内 SNDR；再扫描 Cs 与采集时间，定位 12 位采集链的噪声与建立瓶颈。说明哪一项改善无法靠提高 OSR 解决。',
    topics: [
      { title: '过采样与噪声整形的增益不同', steps: ['不整形时，固定量化噪声被摊入更宽的 Nyquist 带，OSR 加倍带内功率约降 3 dB。', '一阶 NTF 在 DC 有零点，进一步抑制低频量化误差。', '带内积分后功率近似与 OSR⁻³ 成正比，所以一阶整形噪声约降 9 dB/倍频。'], equation: [
        String.raw`\mathrm{NTF}(z)=1-z^{-1}`,
        String.raw`\left|\mathrm{NTF}(e^{j\omega})\right|^2=4\sin^2\left(\frac{\omega}{2}\right)`,
        String.raw`P_{\mathrm{noise,band}}\propto\mathrm{OSR}^{-3}`,
      ], example: 'OSR 加倍时，一阶整形带内噪声功率约降 9 dB，未整形的白量化噪声约降 3 dB。两者的差距因此再扩大约 6 dB。', boundary: '这些斜率来自白量化误差近似。真实一阶位流可能有空闲音、谐波和输入相关性。' },
      { title: '逐拍积分器与抽取滤波器', steps: ['积分器累加输入与上一拍反馈之差，量化器输出 ±1。', '启动瞬态后取固定长度记录，观察状态是否有界、平均位流是否跟随输入。', '降采样前需先低通；页面盒式平均只展示过程，不代表合格的高抑制度抽取滤波器。'], equation: [
        String.raw`a[n]=a[n-1]+x[n]-y[n-1]`,
        String.raw`y[n]=\operatorname{sign}(a[n])\quad\bigl(\operatorname{sign}(0)=+1\bigr)`,
      ], example: '直流偏置与正弦幅度叠加超过反馈满幅时，积分器可能持续累积。带内频谱再漂亮也必须先检查过载。', boundary: '不把一阶模型外推为高阶稳定性结论。真实开关电容积分器还受 OTA 增益、建立、CMFB 和时钟影响。' },
      { title: '综合预算必须保留误差的物理类别', steps: ['前端、kT/C、比较器、参考与量化的独立随机项采用输入参考平方和。', '采集未建立是确定性历史相关误差，单列满幅最坏值，并在动态链中递推保持电压。', '对照噪声预算估算的 SNDR 与有限仿真序列的 FFT 结果，解释二者的差异。'], equation: [
        String.raw`\sigma_{\mathrm{total}}^2=\sigma_{\mathrm{FE}}^2+\sigma_{kT/C}^2+\sigma_{\mathrm{cmp}}^2+\sigma_{\mathrm{ref}}^2+\frac{\mathrm{LSB}^2}{12}`,
        String.raw`\begin{gathered}\alpha=e^{-t_{\mathrm{acq}}/(RC)}\\V_{\mathrm{hold}}[n]=\alpha V_{\mathrm{hold}}[n-1]+(1-\alpha)V_{\mathrm{in}}[n]\end{gathered}`,
      ], example: '提高 Cs 降低采样热噪声，但若 RC 未建立，动态 SNDR 仍可能下降；先找到最大误差源再花功耗或面积。', boundary: 'MOS 运放预算沿用真实仿真快照并检查是否过期；行为级链仍不代表完整管级 ADC 的验证。' },
    ], questions: [['OSR 加倍为何不一定看到准确 9 dB 的 SNDR 提升？', '9 dB 是一阶白量化误差的带内噪声近似；有限记录、空闲音、谐波、输入频点和过载都可能改变仿真结果。'], ['能否把 10 LSB 建立误差和 1 LSB RMS 噪声直接平方和？', '不应无条件这样做。建立误差具有确定性与样本历史，需单列最坏值并在动态模型中递推。']],
  },
};
