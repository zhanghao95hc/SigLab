import type { Params, Point } from './models.ts';
import type { ExtraModel } from './extraModels.ts';
import type { MosDevice } from './opampMos.ts';
export const foldedSources = {
  cmfb:'https://www.eecis.udel.edu/~vsaxena/courses/ece614/f14/Lectures.htm',
  design:'https://rfic.eecs.berkeley.edu/courses/ee240sp06/hw/hw6.pdf',
};
export function foldedBias(p:Params) {
  const input=p.tail/2, fold=p.branch-input, currentOK=fold>0, i=Math.max(1,fold)*1e-6, ov=p.ov;
  const fx=p.vdd-2*ov-.2, ns=ov+.1, tailNode=p.vcm-.45-ov;
  const lower=ns+ov, upper=fx-ov, margin=Math.min(p.cmref-lower,upper-p.cmref), tailMargin=tailNode-ov, inputMargin=fx-tailNode-ov;
  const wn=(amps:number)=>2*amps/(200e-6*ov*ov), wp=(amps:number)=>2*amps/(100e-6*ov*ov);
  const gm=2*i/ov, gmIn=2*input*1e-6/ov;
  const ro=1/(.02*i), roFx=1/(.02*(p.branch+input)*1e-6);
  const rup=ro+roFx+gm*ro*roFx, rdn=2*ro+gm*ro*ro, rout=rup*rdn/(rup+rdn);
  const rs=p.rsense*1e3, rd=rout*rs/(rout+rs); // DM half-circuit sees Rs; full differential port sees 2Rs.
  return { input,fold,currentOK,fx,ns,tailNode,lower,upper,margin,tailMargin,inputMargin,
    vbt:.45+ov,vbp:p.vdd-.45-ov,vbpc:fx-.45-ov,vbn:.45+ov,vbnc:ns+.45+ov,
    win:wn(input*1e-6),wtail:wn(p.tail*1e-6),wtop:wp(p.branch*1e-6),wpc:wp(i),wnc:wn(i),wns:wn(i),
    gm,gmIn,rout,rd,gain:gmIn*rd,power:2*p.branch*p.vdd,
    valid:currentOK && margin>0 && tailMargin>0 && inputMargin>0 };
}
export function foldedDevices(p:Params):MosDevice[] {
  const b=foldedBias(p), devices:MosDevice[]=[];
  const add=(id:string,type:'NMOS'|'PMOS',d:string,g:string,s:string,w:number,x:number,y:number,role:string,detail:string)=>devices.push({id,type,d,g,s,b:type==='NMOS'?'VSS':'VDD',w,x,y,role,detail});
  for(const [side,x,fx,out,ns] of [['L',240,'fxL','outn','nsL'],['R',760,'fxR','outp','nsR']] as const) {
    add('MPB'+side,'PMOS',fx,'vbp','VDD',b.wtop,x,120,'上拉恒流源','每支供应 IB；在折叠节点分流到输入管与 PMOS 共栅管。');
    add('MPC'+side,'PMOS',out,'vbpc',fx,b.wpc,x,275,'折叠共栅管','S 接 fx，D 接输出。平衡时流过 IB−Itail/2；不能把 IB 当成此管电流。');
    add('MNC'+side,'NMOS',out,'vbnc',ns,b.wnc,x,425,'下拉共栅管','隔离输出与底部电流源；输出需高于 ns+VOV，才能保持饱和。');
    add('MNS'+side,'NMOS',ns,'vbn','VSS',b.wns,x,550,'CMFB 执行管','两侧栅共同受 VBN 控制；VBN 增大会增加下拉电流，降低两输出平均值。');
  }
  add('M1','NMOS','fxL','vip','tail',b.win,420,245,'正输入管','Vin+ 增加使左输入电流增加，左折叠电流减少、outn 下降；右端 outp 上升。');
  add('M2','NMOS','fxR','vin','tail',b.win,580,245,'负输入管','与 M1 共用尾源；本例 outp−outn 对 vip−vin 为正增益。');
  add('MT','NMOS','tail','vbt','VSS',b.wtail,500,455,'输入尾电流源','偏置 vbt 固定输入总电流。输入共模过低会让尾源失去饱和余量。');
  return devices;
}
export function foldedLoop(p:Params) {
  const b=foldedBias(p), tOut=b.rout*p.cl*1e-12, tSense=p.rsense*1e3*p.csense*1e-12/2, tEA=1/(2*Math.PI*p.cmpole*1e3), dc=p.cmgain*b.gm*b.rout;
  const mag=(w:number)=>dc/Math.sqrt((1+(w*tOut)**2)*(1+(w*tSense)**2)*(1+(w*tEA)**2));
  let lo=0,hi=1e13; for(let i=0;i<90;i++){const mid=(lo+hi)/2;if(mag(mid)>1)lo=mid;else hi=mid;}
  const wu=(lo+hi)/2, pm=180-[tOut,tSense,tEA].reduce((s,t)=>s+Math.atan(wu*t)*180/Math.PI,0);
  return { tOut,tSense,tEA,dc,unity:wu/(2*Math.PI),pm,mag,phase:(w:number)=>-[tOut,tSense,tEA].reduce((s,t)=>s+Math.atan(w*t)*180/Math.PI,0),residual:p.disturb*1e-6*b.rout/(1+dc) };
}
export function foldedResponse(p:Params) {
  const b=foldedBias(p), l=foldedLoop(p), end=8e-6;
  const dt=Math.min(2e-9,l.tSense/5,l.tEA/5,p.cl*1e-12/(b.gm*p.cmgain)*.15), n=Math.ceil(end/dt), h=end/n, stride=Math.max(1,Math.floor(n/1000));
  let v=0,sense=0,control=0,clipped=false;
  const rows:{t:number;cm:number;sense:number;bias:number;vp:number;vn:number}[]=[];
  const dv=(t:number,a:number,c:number)=>((t>=1e-6?p.disturb*1e-6:0)-a/b.rout-b.gm*c)/(p.cl*1e-12);
  // RK4 of plant, detector and EA. Saturation is an explicit display/actuator limit, not a stability test.
  const rhs=(t:number,a:number,z:number,c:number)=>[dv(t,a,c),(a-z)/l.tSense,(p.cmgain*z-c)/l.tEA];
  for(let k=0;k<=n;k++) {
    const t=k*h;
    if(k%stride===0||k===n){const vd=.2*Math.sin(2*Math.PI*100e3*t);rows.push({t:t*1e6,cm:p.cmref+v,sense:p.cmref+sense,bias:b.vbn+control,vp:p.cmref+v+vd/2,vn:p.cmref+v-vd/2});}
    const a=rhs(t,v,sense,control),c=rhs(t+h/2,v+a[0]*h/2,sense+a[1]*h/2,control+a[2]*h/2),d=rhs(t+h/2,v+c[0]*h/2,sense+c[1]*h/2,control+c[2]*h/2),e=rhs(t+h,v+d[0]*h,sense+d[1]*h,control+d[2]*h);
    const raw=v+h*(a[0]+2*c[0]+2*d[0]+e[0])/6;
    v=Math.max(-p.cmref,Math.min(p.vdd-p.cmref,raw)); clipped ||= raw!==v;
    sense+=h*(a[1]+2*c[1]+2*d[1]+e[1])/6;
    control=Math.max(-p.ov/2,Math.min(p.ov/2,control+h*(a[2]+2*c[2]+2*d[2]+e[2])/6));
  }
  return {rows,clipped};
}
export function foldedModel(p:Params):ExtraModel {
  const b=foldedBias(p),l=foldedLoop(p),r=foldedResponse(p);
  const green='var(--trace-primary)',orange='var(--trace-secondary)',blue='var(--trace-blue)',grey='var(--trace-reference)';
  const points=(fn:(x:typeof r.rows[number])=>number):Point[]=>r.rows.map(x=>({x:x.t,y:fn(x)}));
  const sweep=Array.from({length:181},(_,i)=>{const x=i/20;return {x,w:2*Math.PI*10**x};});
  return {
    metrics:[['折叠支路电流',`${b.fold.toFixed(1)} μA`],['最小输出余量',`${b.margin.toFixed(3)} V`],['共模相位裕度',`${l.pm.toFixed(1)}°`],['线性稳态共模误差',`${(l.residual*1e3).toFixed(3)} mV`]],
    values:{fold:b.fold,margin:b.margin,pm:l.pm,residual:l.residual,gm:b.gmIn,gain:b.gain},
    summary:'NMOS 输入、11 管全差分 folded-cascode；电流/尺寸与偏置为忽略 λ 的首轮估算，输出阻抗为含 λ=0.02 的级联近似。连续 CMFB 三极点模型从理想已平衡工作点开始，独立于 MOS SPICE，不作数值标定；每端 1 μs 后注入同向电流。',
    warnings:[...(!b.currentOK?['IB≤Itail/2：折叠支路无正电流预算。示意尺寸按最小正电流显示，模型曲线不可视为合法设计。']:[]),...(b.margin<=0?['输出共模参考超出饱和摆幅窗口。']:[]),...(b.tailMargin<=0?['输入共模过低：尾管失去饱和余量。']:[]),...(b.inputMargin<=0?['输入管漏源余量不足。']:[]),...(l.pm<45?['共模裕度不足 45°；不要把差模稳定或输出限幅当作 CMFB 稳定。']:[]),...(r.clipped?['行为轨迹触及电源限幅；有界不代表稳定。']:[])],
    views:[
      {id:'cm',label:'共模扰动恢复',x:'时间 / μs',y:'相对参考共模偏差 / mV',digitsY:2,series:[{label:'Vcm−VCMref',color:green,points:points(x=>(x.cm-p.cmref)*1e3)},{label:'Vsense−VCMref',color:orange,points:points(x=>(x.sense-p.cmref)*1e3)}],note:'两端各在 1 μs 注入 ΔI；检测节点的电容产生延迟。这里是独立三极点行为模型。'},
      {id:'outputs',label:'全差分与平均值',x:'时间 / μs',y:'输出 / V',digitsY:3,series:[{label:'Vout+',color:green,points:points(x=>x.vp)},{label:'Vout−',color:orange,points:points(x=>x.vn)},{label:'平均值',color:blue,points:points(x=>x.cm)}],note:'额外叠加规定的 0.2 V 差分峰值、100 kHz 示意信号，用来辨认平均值；不是闭环差模 MOS 响应。'},
      {id:'bias',label:'偏置执行过程',x:'时间 / μs',y:'VBN 相对基值增量 / mV',digitsY:3,series:[{label:'ΔVBN',color:orange,points:points(x=>(x.bias-b.vbn)*1e3)}],note:'Vcm 高→检测高→VBN 高→下拉电流增加→Vcm 降。执行器增量限制在 ±VOV/2。'},
      {id:'loop',label:'共模环路幅度',x:'频率 / Hz（对数）',y:'环路增益 / dB',logX:true,series:[{label:'Tcm',color:green,points:sweep.map(x=>({x:x.x,y:20*Math.log10(l.mag(x.w))}))},{label:'0 dB',color:grey,dashed:true,points:[{x:0,y:0},{x:9,y:0}]}],note:'三极点分别来自输出、(Rs/2)Csense 与误差放大器；差模环路未包含在此图。'},
      {id:'phase',label:'共模环路相位',x:'频率 / Hz（对数）',y:'相位 / °',logX:true,series:[{label:'相位',color:blue,points:sweep.map(x=>({x:x.x,y:l.phase(x.w)}))}],note:`0 dB 交越 ${(l.unity/1e6).toFixed(3)} MHz；在这个频率读 PM，不能拿差模 PM 替代。`},
    ],
    table:{columns:['设计量','首轮估算','设计条件'],rows:[['IB / Itail / IF',`${p.branch} / ${p.tail} / ${b.fold.toFixed(1)} μA`,'IF=IB−Itail/2 > 0'],['VBT / VBP',`${b.vbt.toFixed(3)} / ${b.vbp.toFixed(3)} V`,'尾管 / 顶部电流源'],['VBPC / VBNC',`${b.vbpc.toFixed(3)} / ${b.vbnc.toFixed(3)} V`,'固定折叠点 fx 与下拉中间点 ns'],['VBN 基值',`${b.vbn.toFixed(3)} V`,'CMFB 围绕此值调节两侧下拉'],['输出饱和窗口',`${b.lower.toFixed(3)} ～ ${b.upper.toFixed(3)} V`,'每一输出均须落在窗口内'],['输入尾管余量',`${b.tailMargin.toFixed(3)} V`,'VICM−VTH−2VOV > 0'],['Rs 差模负载',`${(2*p.rsense).toFixed(0)} kΩ`,'两只电阻串在两输出之间；共模不按接地负载处理'],['首轮差模增益',`${(20*Math.log10(Math.max(b.gain,1e-12))).toFixed(1)} dB`,'半电路 gm,in·(Rout∥Rs)；全差分端口的 2Rs 与 2Rout 并联']]},
    checks:[{label:'折叠电流 ≥ 20 μA',pass:b.fold>=20,value:`${b.fold.toFixed(1)} μA`},{label:'输入与输出余量合法，输出 ≥ 0.5 V',pass:b.valid&&b.margin>=.5,value:`输出 ${b.margin.toFixed(3)} V / 尾管 ${b.tailMargin.toFixed(3)} V`},{label:'CMFB PM ≥ 55°',pass:l.pm>=55,value:`${l.pm.toFixed(1)}°`},{label:'共模静态误差 ≤ 5 mV',pass:b.valid&&Math.abs(l.residual)<=.005,value:`${(l.residual*1e3).toFixed(3)} mV`}],
  };
}
