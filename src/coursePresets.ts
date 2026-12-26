import type { LessonId } from './courseSchema.ts';

// Loading a saved preset needs only this catalogue, without building circuit fixtures.
export type CoursePreset={id:string;title:string;engine:'ngspice'|'behavioral';description:string;criterion:string;limitations:string};
const preset=(id:string,title:string,engine:CoursePreset['engine'],description:string,criterion:string,limitations:string):CoursePreset=>({id,title,engine,description,criterion,limitations});
const modelLimit='行为级数值实验，不代表晶体管级、PVT 或流片验收。';
const mosLimit='LEVEL=1 教学 MOS；阈值是课程练习规格，不是工艺或产品保证。';
export const coursePresets:Record<LessonId,CoursePreset[]>={
 intro:[preset('rc-step','RC 阶跃建立','ngspice','标称 10 kΩ / 100 pF、1 V 阶跃，使用输入实际上升沿。','末端误差 ≤ 阶跃幅度的 0.3%；进入 ±1% 后保持至少 0.5τ。','理想 R、C，不含寄生。')],
 device:[preset('device-scan','MOS 栅压扫描','behavioral','固定 VDS=0.9 V、W/L=20，扫描 VGS。','VGS=1.2 V 的 ID 为 0.9–1.3 mA。',modelLimit)],
 mos:[preset('common-source','共源级稳态摆幅','ngspice','标称 100 kHz、10 mV 输入；跳过第一个周期。','输出峰峰值 40–300 mV。',mosLimit)],
 bias:[preset('pair-balance','差分对零点与镜像误差','behavioral','标称 3% 镜像比例误差，检查零差分输入附近的输出电流偏差。','±10 mV 输入区间的平均差分电流绝对值 ≤ 1 µA。',modelLimit)],
 folded:[preset('folded-step','全差分闭环阶跃','ngspice','10 mV 差分阶跃，参考目标来自独立 DC 求解。','差分输出相末误差 ≤ 100 µV。',mosLimit)],
 opamp:[preset('miller-step','Miller MOS 闭环阶跃','ngspice','运行 Miller MOS 电路；阶跃后的独立 DC 解作为目标。','21 µs 时相对 DC 目标误差 ≤ 100 µV。',mosLimit),preset('ahuja-step','Ahuja MOS 闭环阶跃','ngspice','运行 Ahuja MOS 电路，采用同样误差规格。','21 µs 时相对 DC 目标误差 ≤ 100 µV。',mosLimit)],
 noise:[preset('nonlinear-rms','单音失真与 RMS','behavioral','1 kHz 三阶非线性正弦；RMS 目标由正弦矩解析计算。','整周期输出 RMS 相对解析值误差 ≤ 0.5%。','确定性三阶模型；随机噪声未注入 TRAN，不能将数值残差当物理噪声。')],
 sampling:[
  preset('sc-integrator','SC 积分器 · 基础误差预算','ngspice','封装五管 OTA + 两相开关；检查第 2–4 个积分相。','虚地相末误差 ≤ 2 mV；每次输出步进误差 ≤ 0.5 mV。','基础档允许有限增益误差。开关仅含 Ron/Roff，无电荷注入；不代表高精度 ADC 前端。'),
  preset('sc-integrator-12bit','SC 积分器 · 12 位半 LSB','ngspice','同一电路使用 1 V 满量程的 12 位半 LSB 预算。','虚地误差、输出步进误差均 ≤ 122.07 µV；标称五管 OTA 预计未达标。','严格档刻意保留当前有限增益误差。延长积分相不能消除全部静态误差。'),
  preset('continuous-sampling','连续输入相末采样','ngspice','70.3125 kHz 相干输入；跳过 16 相，检查随后的 64 相。','每相相末读数相对启动感知 RC 解析参考误差 ≤ 20 µV。','理想受控开关与线性 Ron。该规格验证模型一致性，不是 12 位采集误差规格。'),
 ],
 comparator:[preset('decision','比较器判决时限','behavioral','使用课程当前差分输入、失调和判决时限。','截止时刻必须达到真实输入方向的 ±0.5 V 门限，允许 5 mV 误差。','再生行为模型。失调引起错误方向或时限不足均不通过。')],
 dac:[preset('dac-linearity','DAC 逐码误差','behavioral','固定种子的 8 位电容阵列；逐码检查实际输出与理想值。','全码范围最大绝对电压误差 ≤ 1 LSB（1/256 V）。',modelLimit)],
 sar:[preset('sar-dynamic','SAR 动态误差','behavioral','使用本章相干输入、固定种子的量化和失配模型。','去除理想输入后的误差 RMS ≤ 1 LSB（1/256 V）。',modelLimit)],
 architectures:[preset('architecture-shaping','架构输出幅度与误差','behavioral','使用统一 6 位 SAR / ΔΣ / NS-SAR 基线、归一化时钟。','SAR 和 NS-SAR 输出相对共同输入的 RMS 误差 ≤ 2/64 V。',modelLimit)],
 delta:[preset('delta-average','一阶 ΔΣ 长期均值','behavioral','丢弃启动段；积分器与量化器逐拍运行。','完整输出码流均值与输入 DC 的误差 ≤ 2/N（N 为样本数）。',modelLimit)],
 sram:[preset('sram-read-array','SRAM 2×2 · 四地址读出验收','ngspice','先写 0、1、1、0，再按 00、01、10、11 回读。','每次实际 SAE 上升前 50 ps：正确方向 ΔBL ≥ 50 mV；锁存输出满足 0.3/0.7 VDD。','完整 MOS 外围与读写辅助；教学阈值不包含感放失调分布和 PVT 保证。')],
 digital:[preset('inverter-levels','CMOS 反相器电平','ngspice','实际 MOS、50 fF 负载；按输入边沿定位高低输出窗口。','每个建立后采样点满足 VOL ≤ 0.3 VDD、VOH ≥ 0.7 VDD。',mosLimit)],
};
export function validateCoursePresetSelection(lesson:LessonId,raw:unknown):string {
 if(typeof raw!=='string'||!coursePresets[lesson].some(p=>p.id===raw))throw Error('课程验收预设不存在');return raw;
}
