import { compileSchematic, parseEngineering, validateSchematic } from './schematic.ts';
import type { Schematic } from './schematic.ts';

export type NoiseConfig={version:1;source:string;positive:string;negative:string;start:string;stop:string;points:string;kfN:string;kfP:string};
export type NoiseRow=[number,number,number|null];
export type NoiseContributor={path:string;kind:string;outputRms:number|null;thermalRms:number|null;flickerRms:number|null;density:number|null};
export type NoiseData={config:NoiseConfig;inputUnit:'V'|'A';rows:NoiseRow[];outputRms:number;inputRms:number|null;engineOutputRms:number;engineInputRms:number|null;referenceHz:number;contributors:NoiseContributor[];inputUnavailable:number};
export const defaultNoiseConfig=(source='',positive='',negative='0'):NoiseConfig=>({version:1,source,positive,negative,start:'1',stop:'10meg',points:'40',kfN:'0',kfP:'0'});
export function validateNoiseConfig(raw:unknown):NoiseConfig{
 const r=raw as NoiseConfig;if(!r||r.version!==1)throw Error('NOISE 配置版本无效');
 const text=(v:unknown,n=40)=>{if(typeof v!=='string'||v.length>n)throw Error('NOISE 配置文本无效');return v;};
 const c={version:1 as const,source:text(r.source,24),positive:text(r.positive,24),negative:text(r.negative,24),start:text(r.start),stop:text(r.stop),points:text(r.points),kfN:text(r.kfN),kfP:text(r.kfP)};
 const start=parseEngineering(c.start),stop=parseEngineering(c.stop),points=parseEngineering(c.points);if(start<1e-3||stop>1e12||stop<=start||!Number.isInteger(points)||points<1||points>100||Math.ceil(Math.log10(stop/start)*points)>2000)throw Error('NOISE 需 1 mHz–1 THz、递增范围、1–100 点/十倍频且最多 2001 点');
 if(Math.floor(Math.log10(stop/start)*points+1e-8)+1<2)throw Error('NOISE 至少需要两个实际频点，请扩大频带或增加点数');
 for(const k of ['kfN','kfP']as const){const v=parseEngineering(c[k]);if(v<0||v>1e-18)throw Error('教学 MOS1 KF 范围为 0–1e-18；0 表示不加入闪烁噪声');}
 return c;
}
export function compileNoise(input:Schematic,raw:NoiseConfig){
 const config=validateNoiseConfig(raw),graph=structuredClone(input),source=graph.devices.find(d=>d.id===config.source&&['V','I'].includes(d.kind));if(!source)throw Error('NOISE 输入参考需选顶层独立电压源或电流源');
 graph.analysis={...graph.analysis,kind:'ac',start:config.start,stop:config.stop,points:config.points};
 // A unit reference stimulus makes the accompanying AC transfer explicit and reproducible.
 for(const d of [...graph.devices,...(graph.definitions||[]).flatMap(d=>d.devices)])if(['V','I'].includes(d.kind)){d.values.ac=d===source?'1':'0';d.values.phase='0';}
 const prepared=validateSchematic(graph),c=compileSchematic(prepared);if(c.errors.length)throw Error(c.errors.join('；'));
 if(!c.nodes.includes(config.positive)||config.negative!=='0'&&!c.nodes.includes(config.negative)||config.positive===config.negative)throw Error('NOISE 输出需为当前顶层不同节点，可选择对地或差分电压');
 const count=Math.floor(Math.log10(parseEngineering(config.stop)/parseEngineering(config.start))*parseEngineering(config.points)+1e-8)+1;
 if(count*(3+c.noiseDevices.length*6)>1000000)throw Error('噪声分项数据超过 100 万单元，请降低每十倍频点数或缩小频带');
 const command=`unset sqrnoise\nnoise v(${config.positive}${config.negative==='0'?'':','+config.negative}) ${source.kind}_${source.id} dec ${parseEngineering(config.points)} ${parseEngineering(config.start)} ${parseEngineering(config.stop)} 1\nsetplot noise2\nwrdata noise-total.dat onoise_total inoise_total\nsetplot noise1\nset filetype=ascii\nwrite noise-raw.dat all\nquit\n.endc`;
 const netlist=c.netlist.replace(/(\.model \S+ (NMOS|PMOS) \([^\r\n]*)(\))/g,(_all,a,kind,z)=>a+` KF=${parseEngineering(kind==='NMOS'?config.kfN:config.kfP)} AF=1`+z).replace('quit\n.endc',command);
 return{...c,graph:prepared,config,netlist,inputUnit:source.kind==='V'?'V' as const:'A' as const};
}
export function noiseRms(rows:NoiseRow[],column:1|2){
 if(rows.length<2||rows.some(r=>r[column]===null))return null;let power=0;
 for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i];power+=(b[0]-a[0])*((a[column]??0)**2+(b[column]??0)**2)/2;}
 const rms=Math.sqrt(power);if(!Number.isFinite(rms))throw Error('噪声积分数值溢出');return rms;
}
export function parseNoiseRaw(raw:string){
 const n=Number(raw.match(/No\. Variables:\s*(\d+)/)?.[1]),points=Number(raw.match(/No\. Points:\s*(\d+)/)?.[1]);
 if(!raw.includes('Flags: real')||!Number.isInteger(n)||!Number.isInteger(points)||n<3||n>8192||points<2||points>2001||n*points>1000000)throw Error('噪声原始向量格式或容量无效');
 const header=raw.match(/\r?\nVariables:[ \t]*\r?\n([\s\S]*?)\r?\nValues:/)?.[1],tail=raw.split('Values:')[1];if(!header||!tail)throw Error('缺少噪声向量目录或样本');
 const columns=header.trim().split(/\r?\n/).map((line,i)=>{const fields=line.trim().split(/\s+/);if(Number(fields[0])!==i||!fields[1])throw Error('噪声向量索引无效');return fields[1].toLowerCase();});if(columns.length!==n||columns[0]!=='frequency'||new Set(columns).size!==n)throw Error('噪声向量不完整');
 const lines=tail.trim().split(/\r?\n/).map(l=>l.trim()).filter(Boolean);if(lines.length!==points*n)throw Error('噪声原始数据提前结束');
 const rows:number[][]=[];for(let i=0;i<points;i++){const first=lines[i*n].split(/\s+/);if(Number(first[0])!==i||first.length!==2)throw Error('噪声样本索引错误');const row=[Number(first[1]),...lines.slice(i*n+1,(i+1)*n).map(Number)];if(row.some(v=>!Number.isFinite(v)||v<0)||row[0]<=0||i&&row[0]<=rows[i-1][0])throw Error('噪声样本包含非有限、负值或非递增频率');rows.push(row);}return{columns,rows};
}
export function buildNoiseData(raw:string,total:number[],c:ReturnType<typeof compileNoise>,acRows:number[][]):NoiseData{
 const data=parseNoiseRaw(raw),out=data.columns.indexOf('onoise_spectrum'),input=data.columns.indexOf('inoise_spectrum');if(out<0||input<0||total.length!==3||total.some(v=>!Number.isFinite(v)||v<0)||data.rows.length!==acRows.length)throw Error('NOISE 结果或积分向量不完整');
 const pos=c.nodes.indexOf(c.config.positive),neg=c.nodes.indexOf(c.config.negative),read=(r:number[],i:number)=>i<0?[0,0]:[r[2*i+1],r[2*i+2]];
 let inputUnavailable=0;const rows:NoiseRow[]=data.rows.map((r,i)=>{if(Math.abs(r[0]-acRows[i][0])>Math.max(1e-12,r[0]*1e-8))throw Error('NOISE 与 AC 频率不一致');const a=read(acRows[i],pos),b=read(acRows[i],neg),valid=Math.hypot(a[0]-b[0],a[1]-b[1])>=1e-15;if(!valid)inputUnavailable++;return[r[0],r[out],valid?r[input]:null];});
 const ref=data.rows.reduce((a,b)=>Math.abs(Math.log(b[0]/1000))<Math.abs(Math.log(a[0]/1000))?b:a),rms=(index:number)=>index<0?null:noiseRms(data.rows.map(r=>[r[0],r[index],0]),1);
 const contributors=c.noiseDevices.map(d=>{const name='onoise_'+d.spiceName,index=data.columns.indexOf(name),flicker=rms(data.columns.indexOf(name+'_1overf')),all=rms(index);return{path:d.path,kind:d.kind,outputRms:all,flickerRms:flicker,thermalRms:all===null||flicker===null?null:Math.sqrt(Math.max(0,all*all-flicker*flicker)),density:index<0?null:ref[index]};});
 return{config:c.config,inputUnit:c.inputUnit,rows,outputRms:noiseRms(rows,1)!,inputRms:noiseRms(rows,2),engineOutputRms:total[1],engineInputRms:inputUnavailable?null:total[2],referenceHz:ref[0],contributors,inputUnavailable};
}
export function validateNoiseData(raw:unknown,graph:Schematic):NoiseData{
 const r=raw as NoiseData,c=compileNoise(graph,r?.config);if(!r||r.inputUnit!==c.inputUnit||!Array.isArray(r.rows)||r.rows.length<2||r.rows.length>2001||r.rows.some((row,i)=>!Array.isArray(row)||row.length!==3||row.some((v,j)=>!(j===2&&v===null)&&(typeof v!=='number'||!Number.isFinite(v)||v<0))||row[0]<=0||i&&row[0]<=r.rows[i-1][0])||!Array.isArray(r.contributors)||r.contributors.length!==c.noiseDevices.length)throw Error('噪声历史数据不完整');
 const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0,near=(a:number|null,b:number|null)=>a===null?b===null:b!==null&&Math.abs(a-b)<=Math.max(1e-24,Math.abs(a)*1e-10);
 if(!finite(r.outputRms)||r.inputRms!==null&&!finite(r.inputRms)||!near(noiseRms(r.rows,1),r.outputRms)||!near(noiseRms(r.rows,2),r.inputRms)||!finite(r.engineOutputRms)||r.engineInputRms!==null&&!finite(r.engineInputRms)||r.inputUnavailable!==r.rows.filter(row=>row[2]===null).length||!r.rows.some(row=>row[0]===r.referenceHz))throw Error('噪声积分与历史样本不一致');
 const seen=new Set<string>();for(const part of r.contributors){if(!c.noiseDevices.some(d=>d.path===part.path&&d.kind===part.kind)||seen.has(part.path)||['outputRms','thermalRms','flickerRms','density'].some(k=>part[k as keyof NoiseContributor]!==null&&!finite(part[k as keyof NoiseContributor])))throw Error('噪声分项历史无效');seen.add(part.path);}
 return structuredClone({...r,config:c.config});
}
export function noiseCsv(data:NoiseData){return['frequency_Hz,output_V_per_sqrtHz,input_'+data.inputUnit+'_per_sqrtHz',...data.rows.map(r=>r.map(v=>v??'').join(','))].join('\n');}
