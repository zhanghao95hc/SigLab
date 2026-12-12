type Point={x:number;y:number|null};
type Metadata={minX:number;maxX:number;minY:number;maxY:number;direction:1|-1|0};
const metadata=new WeakMap<readonly Point[],Metadata>();

export function waveMetadata(points:readonly Point[]):Metadata{
 const cached=metadata.get(points);if(cached)return cached;
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,ascending=true,descending=true;
 for(let i=0;i<points.length;i++){
  const p=points[i];minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);
  if(p.y!==null){minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);}
  if(i){ascending&&=p.x>=points[i-1].x;descending&&=p.x<=points[i-1].x;}
 }
 const result:Metadata={minX,maxX,minY,maxY,direction:ascending?1:descending?-1:0};
 metadata.set(points,result);return result;
}

function lowerBound(points:readonly Point[],x:number,direction:1|-1,skipEqual=false){
 let lo=0,hi=points.length;
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2),value=points[mid].x;
  if(direction*value<direction*x||(skipEqual&&value===x))lo=mid+1;
  else hi=mid;
 }
 return lo;
}

// The plot interpolates both ends separately. Exclude every sample on either boundary.
export function waveWindowInterior<T extends Point>(points:readonly T[],start:number,stop:number):T[]{
 if(!(start<stop)||!points.length)return [];
 const {direction}=waveMetadata(points);
 if(!direction){
  const inner=points.filter(p=>p.x>start&&p.x<stop);
  return points[0].x>points[points.length-1].x?inner.reverse():inner;
 }
 const first=lowerBound(points,direction===1?start:stop,direction,true);
 const end=lowerBound(points,direction===1?stop:start,direction);
 const inner=points.slice(first,end);
 return direction===1?inner:inner.reverse();
}

export function nearestWavePoint<T extends Point>(points:readonly T[],x:number):T{
 if(!points.length)throw Error('没有可读取的波形样本');
 const {direction}=waveMetadata(points);
 if(!direction)return points.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a);
 const i=lowerBound(points,x,direction),left=points[Math.max(0,i-1)],right=points[Math.min(points.length-1,i)];
 return Math.abs(right.x-x)<Math.abs(left.x-x)?right:left;
}

// Keep extrema and gap boundaries. All measurements continue to use the original vectors.
export function displayWavePoints<T extends Point>(points:readonly T[],limit=1800):readonly T[]{
 if(points.length<=limit)return points;
 const selected=new Set<number>([0,points.length-1]),step=Math.ceil(points.length/Math.max(1,Math.floor(limit/4)));
 for(let i=0;i<points.length;i+=step){
  const end=Math.min(points.length,i+step);let min=-1,max=-1;
  selected.add(i);selected.add(end-1);
  for(let j=i;j<end;j++){
   const y=points[j].y;
   if(y===null){if(j===0||points[j-1].y!==null||j===points.length-1||points[j+1].y!==null)selected.add(j);continue;}
   if(min<0||y<points[min].y!)min=j;
   if(max<0||y>points[max].y!)max=j;
  }
  if(min>=0)selected.add(min);if(max>=0)selected.add(max);
 }
 return [...selected].sort((a,b)=>a-b).map(i=>points[i]);
}

export function displayWaveWindow<T extends Point>(points:readonly T[],start:number,stop:number,limit=1800){
 const {direction}=waveMetadata(points);
 if(!direction)return displayWavePoints(points,limit);
 const first=lowerBound(points,direction===1?start:stop,direction),last=lowerBound(points,direction===1?stop:start,direction);
 return displayWavePoints(points.slice(Math.max(0,first-1),Math.min(points.length,last+2)),limit);
}
