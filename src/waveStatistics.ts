export type StatisticsPoint={x:number;y:number|null};
export type StatisticsCurve={id:string;label:string;unit:string;points:readonly StatisticsPoint[]};
export type HistogramBin={lower:number;upper:number;count:number;probability:number};
export type CdfPoint={value:number;count:number;probability:number};
export type WaveStatistics={
 range:[number,number]|null;requestedRange:[number,number]|null;inputCount:number;sampleCount:number;missingCount:number;invalidXCount:number;
 min:number|null;max:number|null;mean:number|null;standardDeviation:number|null;rms:number|null;p1:number|null;median:number|null;p99:number|null;
 histogram:HistogramBin[];cdf:CdfPoint[];
 weightedMean:number|null;weightedRms:number|null;weightedStandardDeviation:number|null;coveredSpan:number;coverage:number|null;weightingMessage:string;
};

function quantile(values:readonly number[],fraction:number):number|null{
 if(!values.length)return null;
 const at=(values.length-1)*fraction,a=Math.floor(at),b=Math.ceil(at),f=at-a;
 return values[a]*(1-f)+values[b]*f;
}
const coordinateTolerance=(...values:number[])=>8*Number.EPSILON*Math.max(Number.MIN_VALUE,...values.map(Math.abs));

/** Sample distribution uses original points only. Integration clips valid adjacent
 * segments at the window boundaries and never bridges null/NaN samples. */
export function analyzeWaveStatistics(points:readonly StatisticsPoint[],options:{range?:readonly [number,number];bins?:number}={}):WaveStatistics{
 const requested=options.range;
 if(requested&&(!Number.isFinite(requested[0])||!Number.isFinite(requested[1])||requested[0]>=requested[1]))throw Error('统计范围起点必须小于终点，且都为有限数值');
 if(options.bins!==undefined&&(!Number.isInteger(options.bins)||options.bins<1||options.bins>200))throw Error('直方图分箱数须为 1～200 的整数');
 let minX=Infinity,maxX=-Infinity,priorX:number|undefined,ascending=true,descending=true,invalidXCount=0;
 for(const point of points){
  if(!Number.isFinite(point.x)){invalidXCount++;continue;}
  minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x);
  if(priorX!==undefined){ascending&&=point.x>=priorX;descending&&=point.x<=priorX;}priorX=point.x;
 }
 let start=requested?Math.max(requested[0],minX):minX,stop=requested?Math.min(requested[1],maxX):maxX;
 if(Number.isFinite(start)&&Number.isFinite(stop)&&start>stop&&start-stop<=coordinateTolerance(start,stop))start=stop=Math.max(minX,Math.min(maxX,start/2+stop/2));
 const range:[number,number]|null=Number.isFinite(start)&&Number.isFinite(stop)&&start<=stop?[start,stop]:null;
 const values:number[]=[];
 let missingCount=0,mean=0,m2=0,scale=0,scaledSquares=1;
 if(range)for(const point of points){
  const tolerance=coordinateTolerance(point.x,start,stop);
  if(!Number.isFinite(point.x)||point.x<start-tolerance||point.x>stop+tolerance)continue;
  if(point.y===null||!Number.isFinite(point.y)){missingCount++;continue;}
  const value=point.y;values.push(value);
  const delta=value-mean;mean+=delta/values.length;m2+=delta*(value-mean);
  const magnitude=Math.abs(value);
  if(magnitude){if(scale<magnitude){scaledSquares=1+scaledSquares*(scale/magnitude)**2;scale=magnitude;}else scaledSquares+=(magnitude/scale)**2;}
 }
 values.sort((a,b)=>a-b);
 const count=values.length,min=count?values[0]:null,max=count?values[count-1]:null;
 const histogram:HistogramBin[]=[],cdf:CdfPoint[]=[];
 if(count){
  const binCount=min===max?1:options.bins??Math.min(64,Math.max(8,Math.ceil(Math.sqrt(count))));
  const magnitude=Math.max(Math.abs(min!),Math.abs(max!)),lo=magnitude?min!/magnitude:0,hi=magnitude?max!/magnitude:0,normalizedWidth=(hi-lo)/binCount;
  if(normalizedWidth===0){histogram.push({lower:min!,upper:max!,count,probability:1});}
  else{
   for(let i=0;i<binCount;i++)histogram.push({lower:i===0?min!:magnitude*(lo+i*normalizedWidth),upper:i===binCount-1?max!:magnitude*(lo+(i+1)*normalizedWidth),count:0,probability:0});
   for(const value of values)histogram[Math.max(0,Math.min(binCount-1,Math.floor((value/magnitude-lo)/normalizedWidth)))].count++;
   for(const bin of histogram)bin.probability=bin.count/count;
  }
  for(let i=0;i<count;){let end=i+1;while(end<count&&values[end]===values[i])end++;cdf.push({value:values[i],count:end,probability:end/count});i=end;}
 }
 let coveredSpan=0,weightedMean=0,weightedM2=0;
 if(range&&(ascending||descending))for(let i=1;i<points.length;i++){
  let a=points[i-1],b=points[i];
  if(!Number.isFinite(a.x)||!Number.isFinite(b.x)||a.y===null||b.y===null||!Number.isFinite(a.y)||!Number.isFinite(b.y)||a.x===b.x)continue;
  if(a.x>b.x)[a,b]=[b,a];
  const lo=Math.max(start,a.x),hi=Math.min(stop,b.x);if(lo>=hi)continue;
  const span=hi-lo,ya=a.y!+(b.y!-a.y!)*(lo-a.x)/(b.x-a.x),yb=a.y!+(b.y!-a.y!)*(hi-a.x)/(b.x-a.x);
  const segmentMean=ya/2+yb/2,segmentVariance=(yb-ya)**2/12,combinedSpan=coveredSpan+span,delta=segmentMean-weightedMean;
  weightedMean+=delta*span/combinedSpan;
  weightedM2+=span*segmentVariance+(coveredSpan?delta*delta*(coveredSpan/combinedSpan)*span:0);
  coveredSpan=combinedSpan;
 }
 const weightedSigma=coveredSpan?Math.sqrt(Math.max(0,weightedM2/coveredSpan)):null;
 let weightingMessage='按有效相邻原始点做分段线性积分，窗口边界在同一段内插值。';
 if(!ascending&&!descending)weightingMessage='横轴不是单调扫描，区间可能重复经过；不计算横轴加权统计。';
 else if(!coveredSpan)weightingMessage='此范围没有可积分的有效相邻点；单点或缺失间隔不能用于横轴加权统计。';
 else if(range&&coveredSpan<stop-start-Math.max(1e-30,(stop-start)*1e-10))weightingMessage+=' 缺失区段已排除，数值仅代表已覆盖部分。';
 return {range,requestedRange:requested?[requested[0],requested[1]]:null,inputCount:points.length,sampleCount:count,missingCount,invalidXCount,
  min,max,mean:count?mean:null,standardDeviation:count?Math.sqrt(Math.max(0,m2/count)):null,rms:count?(scale?scale*Math.sqrt(scaledSquares/count):0):null,
  p1:quantile(values,.01),median:quantile(values,.5),p99:quantile(values,.99),histogram,cdf,
  weightedMean:coveredSpan?weightedMean:null,weightedRms:weightedSigma===null?null:Math.hypot(weightedMean,weightedSigma),weightedStandardDeviation:weightedSigma,
  coveredSpan,coverage:range&&stop>start?Math.min(1,Math.max(0,coveredSpan/(stop-start))):null,weightingMessage};
}

export function waveStatisticsCsv(stats:WaveStatistics,context:{label:string;unit:string;axisUnit?:string}):string{
 const rows:unknown[][]=[['section','name','value','unit','count','probability','lower','upper'],['source',context.label,'',context.unit],
  ['range','start',stats.range?.[0],context.axisUnit??''],['range','stop',stats.range?.[1],context.axisUnit??''],
  ['samples','count',stats.sampleCount],['samples','missing',stats.missingCount],['samples','invalid_x',stats.invalidXCount]];
 for(const key of ['min','max','mean','standardDeviation','rms','p1','median','p99','weightedMean','weightedRms','weightedStandardDeviation'] as const)rows.push(['metric',key,stats[key],context.unit]);
 rows.push(['integration','covered_span',stats.coveredSpan,context.axisUnit??''],['integration','coverage',stats.coverage,'ratio']);
 for(const [i,bin]of stats.histogram.entries())rows.push(['histogram',i,'',context.unit,bin.count,bin.probability,bin.lower,bin.upper]);
 for(const point of stats.cdf)rows.push(['cdf','',point.value,context.unit,point.count,point.probability]);
 return '\ufeff'+rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
