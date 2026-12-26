import { parseEngineering } from './schematic.ts';
import type { CircuitResult } from './schematic.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import type { WavePoint } from './workbenchWaveforms.ts';

type Operator = '+' | '-' | '*' | '/';
type Dimension = readonly [volts:number, amps:number];
type Complex = readonly [real:number, imag:number];
type Reader = (index:number)=>Complex|null;
type Signal = { dim:Dimension; read:Reader };
type Lookup = (kind:'V'|'I',name:string)=>Reader;
export type Projection = 'real'|'mag'|'db'|'phase';
const voltage:Dimension=[1,0], current:Dimension=[0,1];
const zero:Reader=()=>[0,0];
const syntax=()=>Error('表达式需要 V(节点)、I(电压源)、数值或括号，运算符为 + − * /。');

export function divideComplex(x:Complex,y:Complex):[number,number]|null {
  const scale=Math.max(Math.abs(y[0]),Math.abs(y[1]));
  if (!scale) return null;
  const re=y[0]/scale,im=y[1]/scale,norm=re*re+im*im;
  return [(x[0]/scale*re+x[1]/scale*im)/norm,(x[1]/scale*re-x[0]/scale*im)/norm];
}

function combine(left:Signal, op:Operator, right:Signal):Signal {
 const [v,a]=left.dim,[w,b]=right.dim;
 if ((op==='+'||op==='-')&&(v!==w||a!==b)) throw Error('相加或相减的两端必须具有相同单位，例如 V(out) - 1mV。');
 const dim:Dimension=op==='*'?[v+w,a+b]:op==='/'?[v-w,a-b]:left.dim;
 return {dim,read(index){
  const x=left.read(index),y=right.read(index);
  if (!x||!y) return null;
  if (op==='+') return [x[0]+y[0],x[1]+y[1]];
  if (op==='-') return [x[0]-y[0],x[1]-y[1]];
  if (op==='*') return [x[0]*y[0]-x[1]*y[1],x[1]*y[0]+x[0]*y[1]];
  return divideComplex(x,y);
 }};
}

// Parse the bounded arithmetic grammar once and bind columns before walking the samples.
export function compileExpression(formula:string,lookup:Lookup=()=>zero):Signal {
 if (!formula.trim()||formula.length>360) throw Error('表达式长度应为 1–360 个字符。');
 let rest=formula.trim(),terms=0;
 function take(n:number){rest=rest.slice(n).trimStart();}
 function atom():Signal {
  if (++terms>80) throw Error('表达式过长，请减少运算项。');
  if (rest.startsWith('-')||rest.startsWith('+')){
   const sign=rest[0];take(1);const val=atom();
   return sign==='+'?val:{dim:val.dim,read:i=>{const z=val.read(i);return z?[-z[0],-z[1]]:null;}};
  }
  if(rest.startsWith('(')){take(1);const val=sum();if(!rest.startsWith(')'))throw Error('表达式缺少右括号。');take(1);return val;}
  const trace=/^([vi])\(\s*([\w.:#/-]+)\s*(?:,\s*([\w.:#/-]+)\s*)?\)/i.exec(rest);
  if(trace){
   take(trace[0].length);const kind=trace[1].toUpperCase() as 'V'|'I';
   if(kind==='I'&&trace[3]) throw Error('I() 只接受一个电压源。');
   const node=(name:string):Signal=>({dim:kind==='V'?voltage:current,read:kind==='V'&&name==='0'?zero:lookup(kind,name)});
   const base=node(trace[2]);return trace[3]?combine(base,'-',node(trace[3])):base;
  }
  const num=/^((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:meg|[tgkmunpf])?)([va])?/i.exec(rest);
  if(!num) throw syntax();
  take(num[0].length);
  const re=parseEngineering(num[1]),suffix=num[2]?.toUpperCase();
  return {dim:suffix==='V'?voltage:suffix==='A'?current:[0,0],read:()=>[re,0]};
 }
 function product(){let val=atom();while(rest[0]==='*'||rest[0]==='/'){const op=rest[0];take(1);val=combine(val,op,atom());}return val;}
 function sum(){let val=product();while(rest[0]==='+'||rest[0]==='-'){const op=rest[0];take(1);val=combine(val,op,product());}return val;}
 const signal=sum();if(rest.length)throw syntax();return signal;
}

function dimensionUnit([v,a]:Dimension){
 const known:Record<string,string>={'0,0':'1','1,0':'V','0,1':'A','1,-1':'Ω','-1,1':'S','1,1':'W'};
 const power=(u:string,n:number)=>n===1?u:u+'^'+n;
 return known[[v,a].join(',')]??[[v,'V'],[a,'A']].filter(([n])=>n!==0).map(([n,u])=>power(String(u),Number(n))).join('·');
}
export function signalFormula(o:OutputSpec){
 const wave=o.negative&&o.negative!=='0'?'V('+o.positive+','+o.negative+')':'V('+o.positive+')';
 return o.kind==='current'?'I('+o.positive+')':o.kind==='gain'?'('+wave+' / V('+o.reference+'))':wave;
}
export function expressionWave(result:CircuitResult,formula:string,projection:Projection){
 const ac=result.analysis.kind==='ac',stride=ac?2:1;
 const operands=new Map<string,{kind:"V"|"I";name:string}>();
 const lookup:Lookup=(kind,name)=>{
  const branch=kind==='I',names=branch?result.branchCurrents?.sources:result.nodes;
  const col=names?.findIndex(n=>n.toLowerCase()===name.toLowerCase())??-1;
  if(col<0)throw Error('本次运行没有保存 '+kind+'('+name+')。');
  const actual=names![col];
  operands.set(kind+'('+actual+')',{kind,name:actual});
  const rows=branch?result.branchCurrents!.rows:result.rows,offset=1+stride*col;
  return i=>{
   const row=rows[i];if(!row||row[0]!==result.rows[i][0])return null;
   const re=row[offset],im=ac?row[offset+1]:0;
   return Number.isFinite(re)&&Number.isFinite(im)?[re,im]:null;
  };
 };
 const signal=compileExpression(formula,lookup),baseUnit=dimensionUnit(signal.dim);
 const display=ac?projection:'real';
 const unit=display==='phase'?'°':display==='db'?(baseUnit==='1'?'dB':'dB re 1 '+baseUnit):baseUnit;
 let phase:number|null=null;
 const points:WavePoint[]=result.rows.map((row,i)=>{
  const z=signal.read(i);let y:number|null=null;
  if(z&&z.every(Number.isFinite)){
   const mag=Math.hypot(...z);
   if(display==='real')y=z[0];
   if(display==='mag')y=mag;
   if(display==='db'&&mag>0)y=20*Math.log10(mag);
   if(display==='phase'&&mag>0){y=Math.atan2(z[1],z[0])*180/Math.PI;if(phase!==null)y+=360*Math.round((phase-y)/360);}
  }
  if(y!==null&&!Number.isFinite(y))y=null;
  phase=y;return {x:row[0],y};
 });
 return {points,unit,operands:[...operands.values()]};
}

