import { lessonIds } from './courseSchema.ts';
import type { LessonId } from './courseSchema.ts';

export const courseTabs = [
 { id:'principles',title:'原理讲解' },{ id:'lab',title:'交互实验' },
 { id:'challenge',title:'设计挑战' },{ id:'references',title:'参考阅读' },
] as const;
export type CourseTab = typeof courseTabs[number]['id'];
export type LearningTier='basic'|'validation'|'extension';
export type CoursePage = { id:string; title:string; description:string; controls?:boolean; tier?:LearningTier; prerequisite?:string; expected?:string; minutes?:number; optional?:boolean; shortTitle?:string };
export type CourseLocation = { lesson:LessonId; tab:CourseTab; page:string };
const page = (id:string,title:string,description:string,controls?:boolean):CoursePage => ({id,title,description,controls});
const concepts=page('concepts','概念导读','先弄清这一章研究什么，以及它在信号链中的作用。');
const figures=page('figures','电路与波形','对照电路、关键波形与逐步讲解。');
const model=page('model','公式与模型','读公式、理解假设和适用范围。');
const derivation=page('derivation','深入推导','逐步推导关键关系，并用例题验算。');
const selfTest=page('self-test','原理自测','先用自己的话解释，再核对参考答案。');
const principles:Partial<Record<LessonId,CoursePage>>={
 folded:page('performance-guide','性能指标与测量','查看全差分运放各项指标的定义、接线和读法。'),
 architectures:page('atlas','ADC 架构图谱','逐个认识 ADC 架构的信号路径和取舍。'),
 sram:page('variation-guide','PVT 与失配原理','区分全局工艺条件与局部失配，理解对读写裕量的影响。'),
};
const overview=page('overview','实验路线','按学习顺序进入实验，也可以直接选择要验证的指标。');
const coreLessons:Record<LessonId,[string,string]>={
 intro:['RC 阶跃与频率响应','改变电阻或电容，对照时间常数、截止频率与阶跃残差。'],
 device:['MOS 工作区与跨导','改变栅源和漏源电压，辨认工作区，观察漏电流与局部斜率。'],
 mos:['共源级的增益与摆幅','检查静态漏压和饱和余量，再比较增益、带宽和失真。'],
 bias:['差分对的电流分配','观察差分输入如何改变支路电流，检查电流镜误差。'],
 folded:['折叠支路与共模反馈','从支路电流、共模电压和节点余量检查偏置是否可行。'],
 opamp:['运放补偿与稳定性','对比频响和阶跃响应，检查交越频率与相位裕度。'],
 noise:['噪声与谐波失真','区分输入噪声和非线性失真，观察信号幅度对 SNDR 的影响。'],
 sampling:['采样保持与建立误差','改变电容和采集时间，比较建立误差与热噪声。'],
 comparator:['比较器再生与失调','改变差分输入，观察判决方向和再生延迟。'],
 dac:['电容 DAC 的传输特性','比较理想与实际码阶，定位失配引起的线性误差。'],
 sar:['SAR 逐位逼近','沿着每一位的试探码和比较结果，追踪数字输出。'],
 architectures:['ADC 架构对比','比较不同转换方式的资源、延迟和吞吐能力。'],
 delta:['ΔΣ 调制与噪声整形','观察反馈码流，检查过采样对带内误差的影响。'],
 sram:['6T 单元保持、读与写','跟踪字线、位线和内部节点，比较读扰动与写入能力。'],
 digital:['CMOS 逻辑与延迟','从逻辑电平和边沿理解负载、延迟与动态功耗。'],
};
const explore=page('explore','引导式短实验','选一个问题，用 A/B 条件验证你的预测。');
const scan=page('scan','单变量设计扫描','固定其它参数，比较一个参数变化带来的设计取舍。',true);
const method=page('method','实验任务与方法','查看实验步骤、检查点和测量边界。');
const acquisition=page('acquisition','联合采集项目','把采样、SAR 转换和缓存读出串起来。');
const spice=page('spice','SPICE 验证','运行本章的 SPICE 测试并检查波形、工作点和日志。',true);
export const performancePages = { ac:'performance-ac',offset:'performance-offset',noise:'performance-noise',transient:'performance-transient',icmr:'performance-icmr' } as const;
const specialLabs:Partial<Record<LessonId,CoursePage[]>>={
 intro:[spice],
 mos:[spice],
 bias:[page('startup','自偏置与启动','比较零电流平衡点、启动注入和启动管关断。')],
 folded:[
  page('bias-budget','偏置与余量','检查支路电流、各级节点余量和尺寸预算。',true),
  page('bias-generator','同位管与偏置产生','检查 VBP、VBPC、VBNC 的产生和同位管端电压。'),
  page('startup','自偏置与启动','测试参考支路的上电启动和稳态退出。'),
  page('spice','OTA 与 CMFB 管级仿真','在实际 MOS 电路中验证直流偏置和差模、共模双环路。',true),
  page(performancePages.ac,'增益、CMRR 与 PSRR','用四组独立 AC 接线测量增益和抑制比。',true),
  page(performancePages.offset,'DC 输入失调','扫描差分输入，读取单组条件下的输出零交点。',true),
  page('offset-mc','失调蒙特卡洛','固定条件后逐样本抽取失配，观察分布并复现波形。',true),
  page(performancePages.noise,'噪声与预算','运行差分 NOISE，检查频谱、积分与输入参考值。',true),
  page(performancePages.transient,'闭环阶跃与建立','用阶跃后的独立 DC 目标测量动态建立。',true),
  page(performancePages.icmr,'输入共模范围','扫描共模电平，核对增益和各管工作区。',true),
 ],
 opamp:[
  page('comparison','Miller 与 Ahuja 对比','用同一解析模型比较补偿拓扑与指标。',true),
  spice,
  page('mos-sweep','管级补偿扫描','扫描 Cc、CL 和管级设计，复现选中的结果。',true),
  page('fair-power','同功耗补偿对比','在匹配静态功耗后比较两种补偿电路。',true),
 ],
 sampling:[
  page('spectrum','采样频谱','观察采样频谱、混叠、频谱复制与响应。',true),
  page('continuous','连续输入跟踪仿真','用连续正弦运行开关 RC，比较逐周期采集相末读数。',true),
  spice,page('sc-cmfb','开关电容共模反馈','沿两相电荷转移验证共模反馈。'),
 ],
 dac:[page('codes','关键进位码','检查进位码、DNL、INL 与修调前后的读数。',true)],
 sar:[page('spice','从系统到管级','把 SAR 的行为仿真对应到可单独验证的管级模块。')],
 architectures:[
  page('architecture-table','架构资源与约束','对照 Flash、SAR 和 Pipeline 的资源与速度预算。',true),
  page('shaping','噪声整形频谱','比较 SAR、离散时间 ΔΣ 与 Noise-shaping SAR。'),
 ],
 delta:[page('budget','采集链误差预算','分开检查随机噪声、确定性建立和输入参考预算。',true)],
 sram:[
  page('operations','存储机制与读写路径','比较 SRAM、DRAM 与 Flash，再核对 6T 单元的操作顺序。'),
  page('spice','6T 单元 SPICE','运行单元保持、读写及独立 VTC 测试。',true),
  page('snm','SNM 提取','对保持与读偏置的蝴蝶图提取静态噪声裕量。',true),
  page('variation','PVT 与失配仿真','比较工艺角和蒙特卡洛样本，并复现所选波形。',true),
  page('peripherals','辅助 MOS 电路','分别检查预充、写驱动与感测放大器。'),
  page('column','完整列联合仿真','在共享位线中联动单元与外围电路。'),
  page('array','阵列与缓存','观察地址、字线、位线和缓存读写。'),
 ],
 digital:[
  page('timing','寄存器时序','检查最早与最晚到达、setup 和 hold 裕量。',true),
  page('controller','SAR 数字控制','逐拍跟踪控制器、试探码和写入使能。'),
  page('spice','数字门管级 SPICE','测量 CMOS 逻辑门的传播延迟、功耗和数值精度。',true),
 ],
};
export const learningTierLabels:Record<LearningTier,string>={basic:'基础路线',validation:'验证路线',extension:'扩展实验'};
export const courseLearningPaths:Record<LessonId,{prerequisite:string;basic:string[];validation:string[]}>= {
 intro:{prerequisite:'电阻、电容和一阶阶跃响应',basic:['core','explore'],validation:['spice','measurements']},
 device:{prerequisite:'MOS 端子、过驱动电压和饱和条件',basic:['core','explore'],validation:['measurements','scan']},
 mos:{prerequisite:'MOS 直流工作点与 gm、gds',basic:['core','explore'],validation:['spice','measurements']},
 bias:{prerequisite:'MOS 电流镜与差分输入的含义',basic:['core','explore','startup'],validation:['measurements','scan']},
 folded:{prerequisite:'电流镜、差分对和饱和余量',basic:['core','bias-budget','bias-generator','spice'],validation:['performance-ac','performance-offset','performance-noise','performance-transient','measurements']},
 opamp:{prerequisite:'开环增益、负反馈与极点',basic:['core','comparison','spice'],validation:['fair-power','measurements','mos-sweep']},
 noise:{prerequisite:'功率、均方根与频谱',basic:['core','explore'],validation:['measurements','scan']},
 sampling:{prerequisite:'RC 建立、采样保持与电荷守恒',basic:['core','explore','sc-cmfb'],validation:['continuous','spice','measurements']},
 comparator:{prerequisite:'差分输入、失调和正反馈',basic:['core','explore'],validation:['measurements','scan']},
 dac:{prerequisite:'二进制权重、电容分压与量化',basic:['core','codes','explore'],validation:['measurements','scan']},
 sar:{prerequisite:'采样保持、比较器和二进制 DAC',basic:['core','explore','spice'],validation:['measurements','scan']},
 architectures:{prerequisite:'量化误差、SAR 转换与 FFT',basic:['core','architecture-table','shaping'],validation:['measurements','scan']},
 delta:{prerequisite:'离散时间积分器与量化反馈',basic:['core','explore','budget'],validation:['measurements','scan']},
 sram:{prerequisite:'CMOS 反相器、双稳态和位线电容',basic:['operations','core','peripherals','column'],validation:['spice','snm','variation','measurements']},
 digital:{prerequisite:'CMOS 反相器、逻辑电平和时钟',basic:['core','timing','controller'],validation:['spice','measurements']},
};
function withLearningPath(lesson:LessonId,p:CoursePage):CoursePage {
 const path=courseLearningPaths[lesson];
 const tier:LearningTier=path.basic.includes(p.id)?'basic':path.validation.includes(p.id)?'validation':'extension';
 return {...p,tier,prerequisite:tier==='basic'?path.prerequisite:'先完成本章基础路线，并保留一组基准结果。',expected:p.description,minutes:tier==='basic'?10:tier==='validation'?15:20};
}
export function coursePages(lesson:LessonId,tab:CourseTab):CoursePage[]{
 if(tab==='principles'){
  const topic=principles[lesson];
  return [
   {...concepts,shortTitle:'概念'},{...figures,shortTitle:'图解'},{...model,shortTitle:'公式'},{...selfTest,shortTitle:'自测'},
   {...derivation,optional:true},...(topic?[{...topic,optional:true}]:[]),
  ];
 }
 if(tab==='lab'){
  const core=page('core',...coreLessons[lesson],true);
  const available=[core,explore,...(specialLabs[lesson]??[]),page('measurements','一键验收与测量','按预设条件核对目标，查看测量窗口与误差来源。'),scan,method,acquisition];
  const {basic,validation}=courseLearningPaths[lesson];
  const order=[...basic,...validation];
  // The directory, select, previous and next links all follow this one sequence.
  return [overview,...[
   ...order.map(id=>available.find(p=>p.id===id)!),
   ...available.filter(p=>!order.includes(p.id)),
  ].map(p=>withLearningPath(lesson,p))];
 }
 return [tab==='challenge'?page('main','设计挑战','核对规格与设计取舍。',true):page('main','参考阅读','沿着教材与原始论文深入。')];
}
export function courseLocation(lesson:LessonId,tab:CourseTab='principles',id?:string):CourseLocation{
 const pages=coursePages(lesson,tab);
 return {lesson,tab,page:pages.find(p=>p.id===id)?.id??pages[0].id};
}
export function readCourseLocation(hash:string):CourseLocation{
 const [lesson,tab,id,extra]=hash.replace(/^#/,'').split('/');
 if(!lessonIds.includes(lesson as LessonId))return courseLocation('intro');
 const selected=courseTabs.find(t=>t.id===tab)?.id??'principles';
 return courseLocation(lesson as LessonId,selected,extra===undefined?id:undefined);
}
export function courseHref(lesson:LessonId,tab:CourseTab='principles',page?:string):string{
 const route=courseLocation(lesson,tab,page);
 if(!page&&tab==='principles')return '#'+lesson;
 if(tab==='challenge'||tab==='references'||!page)return '#'+lesson+'/'+tab;
 return '#'+lesson+'/'+tab+'/'+route.page;
}
