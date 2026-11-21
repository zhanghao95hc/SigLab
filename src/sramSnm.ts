import type { Point } from './models.ts';
export type SnmSquare={x:number;y:number;size:number};
function interpolate(points:Point[],x:number){let lo=0,hi=points.length-1;if(x<=points[0].x)return points[0].y;if(x>=points[hi].x)return points[hi].y;while(hi-lo>1){const mid=(hi+lo)>>1;if(points[mid].x<x)lo=mid;else hi=mid;}const a=points[lo],b=points[hi];return a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);}
/** Both VTC boundaries decrease on a lobe. A square fits iff high(x+s)-low(x)>=s. */
export function extractSnm(vtc:Point[],vdd:number,resolution=1200,opposite=vtc){
 if(!Number.isFinite(vdd)||vdd<=0||!Number.isInteger(resolution)||resolution<100||resolution>10000||[vtc,opposite].some(curve=>curve.length<3||curve.some((p,i)=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||(i>0&&(p.x<=curve[i-1].x||p.y>curve[i-1].y+1e-6)))))throw Error('SNM 需要单调有效的 VTC 与等比例电压坐标');
 const inverse:Point[]=[];for(const p of [...opposite].reverse()){const q={x:p.y,y:p.x};if(inverse.length&&Math.abs(inverse.at(-1)!.x-q.x)<1e-12)inverse.at(-1)!.y=q.y;else inverse.push(q);}
 if(inverse.length<2)throw Error('VTC 未覆盖翻转区');
 const f=(x:number)=>interpolate(vtc,x),g=(x:number)=>interpolate(inverse,x),dx=vdd/resolution;
 const intervals:{a:number;b:number;sign:number}[]=[];let active:{a:number;b:number;sign:number}|null=null,previous=0;
 for(let i=0;i<=resolution;i++){
  const x=i*dx,diff=f(x)-g(x),sign=Math.abs(diff)<1e-9?0:Math.sign(diff);
  if(active&&sign!==active.sign){const priorX=(i-1)*dx,root=previous*diff<0?priorX+dx*Math.abs(previous)/(Math.abs(previous)+Math.abs(diff)):x;active.b=root;intervals.push(active);active=null;}
  if(sign&&!active)active={a:Math.max(0,(i-1)*dx),b:vdd,sign};previous=diff;
 }
 if(active)intervals.push(active);
 const squares:SnmSquare[]=[];
 for(const lobe of intervals.filter(l=>l.b-l.a>dx*2)){
  let lowSize=0,highSize=lobe.b-lobe.a,best:SnmSquare={x:lobe.a,y:0,size:0};
  for(let iteration=0;iteration<28;iteration++){
   const size=(lowSize+highSize)/2;let found:SnmSquare|null=null;
   for(let i=0;i<=resolution;i++){
    const x=lobe.a+i*dx;if(x+size>lobe.b+1e-12)break;
    const y=lobe.sign>0?g(x):f(x),top=lobe.sign>0?f(x+size):g(x+size);
    if(top-y>=size){found={x,y,size};break;}
   }
   if(found){lowSize=size;best=found;}else highSize=size;
  }
  squares.push(best);
 }
 // Two stable lobes are required; one/zero lobes cannot certify a stored bit.
 const sorted=squares.sort((a,b)=>b.size-a.size).slice(0,2).sort((a,b)=>a.x-b.x);
 return{snm:sorted.length===2?Math.min(...sorted.map(s=>s.size)):0,squares:sorted,gridV:dx};
}
