import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { lessons } from '../content';
import { normalizeSymbol } from '../courseMath';
import type { LessonId } from '../courseSchema';
import { ExperimentPreview } from './ExperimentPreview';
import { RetainedDetails } from './RetainedDetails';
import Formula from './Formula';

// Units describe the physical quantity. Controls may use engineering prefixes.
const symbols:Record<LessonId,[string,string][]> = {
  intro:[['τ','时间常数 RC，s'],['fc','截止频率，Hz'],['H(s)','输出与输入之比'],['ε','阶跃残差占阶跃幅度的比例']],
  device:[['VGS','栅源电压，V'],['VDS','漏源电压，V'],['VOV','过驱动电压，V'],['gm','跨导，S'],['gds','输出电导，S']],
  mos:[['VD','漏极静态电压，V'],['gm','跨导，S'],['ro','小信号输出电阻，Ω'],['CL','负载电容，F'],['Av','电压增益，V/V']],
  bias:[['Vd','差分输入电压，V'],['Itail','两个支路共享的尾电流，A'],['δ','电流镜的相对误差'],['Vos','输入失调电压，V']],
  folded:[['Vod','差分输出电压，V'],['Vocm','输出共模电压，V'],['IB','单侧上拉电流，A'],['IF','单侧折叠支路电流，A'],['CMFB','共模反馈']],
  opamp:[['Cc','补偿电容，F'],['CL','外接负载电容，F'],['PM','相位裕度，°'],['SR','压摆率，V/s'],['RHP','复频域右半平面']],
  noise:[['en','白噪声电压密度，V/√Hz'],['fc','闪烁噪声拐角频率，Hz'],['B','积分上限，Hz'],['SNDR','信号与噪声加失真之比，dB']],
  sampling:[['fs','采样率，S/s'],['NFFT','频谱分析点数'],['Cs','采样电容，F'],['tacq','采集时间，s']],
  comparator:[['Vos','输入失调电压，V'],['τ','再生时间常数，s'],['tdec','判决延迟，s'],['Cref','参考端电容，F']],
  dac:[['VREF','参考电压，V'],['LSB','最低有效位对应的电压步长'],['DNL','相邻码步长偏差，LSB'],['INL','相对参考直线的偏差，LSB']],
  sar:[['N','转换位数，bit'],['VDAC','试探码对应的电压，V'],['Vos','比较器输入失调，V'],['ENOB','有效位数，bit']],
  architectures:[['N','目标分辨率，bit'],['M','比较器数量'],['fclk','时钟频率，Hz'],['tlat','转换延迟，s'],['fs,max','最大采样率，S/s']],
  delta:[['OSR','过采样比'],['NTF','量化噪声传递函数'],['Pᵢᵦ','带内噪声功率'],['LSB','最低有效位对应的步长']],
  sram:[['WL','字线'],['BL / BLB','一对互补位线'],['CR','下拉管与访问管的宽长比之比'],['SNM','静态噪声裕量，V'],['SAE','感测放大器使能信号']],
  digital:[['VTC','电压传输特性'],['tpd','最大传播延迟，s'],['tcd','最小污染延迟，s'],['setup','建立时间，s'],['hold','保持时间，s']],
};

export default function ModelReader({lesson}:{lesson:LessonId}) {
  const [query,setQuery]=useState('');
  const {theory,goal,assumptions}=lessons[lesson];
  const term=normalizeSymbol(query);
  const topics=theory.map((topic,i)=>({topic,i})).filter(({topic})=>
    !term||[topic.title,topic.text,topic.formula??''].some(text=>normalizeSymbol(text).includes(term)));
  return <div className="model-reader">
    <div className="model-topics">
      <p className="model-goal">{goal}</p>
      <div className="model-tools">
        <label><Search size={16}/>
          <input type="text" value={query} aria-label="搜索本章公式和概念" placeholder="查找公式、符号或概念"
            onChange={event=>setQuery(event.target.value)} onKeyDown={e=>{if(e.key==='Escape')setQuery('');}}/>
          {query&&<button type="button" aria-label="清除搜索" onClick={()=>setQuery('')}><X size={16}/></button>}
        </label>
        <span role="status">{term?topics.length+' / ':''}{theory.length} 个专题</span>
      </div>
      {!topics.length&&<p className="empty-topics">没有匹配的专题。试试更短的关键词，或清除搜索查看全部。</p>}
      {topics.map(({topic,i})=>{
        const title=<summary><b>{String(i+1).padStart(2,'0')}</b>{topic.title}</summary>;
        const body=<div className="model-explanation"><p>{topic.text}</p>{topic.formula&&<Formula expression={topic.formula}/>}</div>;
        // Search results are temporary. They must not change the saved reading state.
        return term
          ? <details className="reading-topic theory-model-topic" key={'search:'+topic.title} open>{title}{body}</details>
          : <RetainedDetails className="reading-topic theory-model-topic" key={topic.title}
              stateKey={'model:'+topic.title} initialOpen={i===0}>{title}{open=>open&&body}</RetainedDetails>;
      })}
      <div className="model-limits"><strong>模型的适用条件</strong><p>{assumptions}</p></div>
    </div>
    <details className="model-glossary" open={window.matchMedia('(min-width: 981px)').matches}>
      <summary>符号速查</summary>
      <dl>{symbols[lesson].map(([name,definition])=><div key={name}><dt>{name}</dt><dd>{definition}</dd></div>)}</dl>
    </details>
    <ExperimentPreview lesson={lesson}/>
  </div>;
}
