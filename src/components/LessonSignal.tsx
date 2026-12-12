import { memo, useId } from 'react';
import type { LessonId } from '../courseSchema';

// Decorative traces, normalized to the chapter masthead. No axes, units or simulation data.
type Trace = (x:number) => number;
const sine:Trace=x=>0.5+0.41*Math.sin(x*14);
const step:Trace=x=>x<0.09?0.04:0.91;
const sample:Trace=x=>sine(Math.floor(x*20)/20);
const pulse:Trace=x=>Math.sin(x*16)>0?0.84:0.12;
const settling=(damping:number):Trace=>x=>{
  const t=Math.max(x-0.08,0)*22;
  return .05+.535*(1-Math.exp(-t*damping)*(Math.cos(t)+damping*Math.sin(t)));
};
const transistor:Trace=x=>Math.max(0,x-.2)**2*1.35+.05;
const bitline:Trace=x=>1-Math.max(0,x-.24)*.9;
const ramp:Trace=x=>.06+.86*x;
const traces:Record<LessonId,[Trace,Trace]>={
  intro:[step,x=>.04+.87*(1-Math.exp(-6*Math.max(0,x-.09)))],
  device:[transistor,x=>.05+.75*transistor(x)],
  mos:[sine,x=>.5-.22*Math.sin(x*14)],
  bias:[x=>.5+.42*Math.tanh(6*x-3),x=>.5-.42*Math.tanh(6*x-3)],
  folded:[x=>.5+.4*Math.sin(x*11),x=>.5-.4*Math.sin(x*11)],
  opamp:[settling(.18),settling(.42)],
  noise:[x=>sine(x)+.049*Math.sin(x*270)+.031*Math.cos(x*523),sine],
  sampling:[sine,sample],
  comparator:[x=>.5+.35*Math.sin(x*16),pulse],
  dac:[ramp,x=>ramp(Math.floor(x*12)/12)],
  sar:[()=>.663,x=>[.5,.75,.625,.6875,.65625,.671875,.6640625,.66015625][Math.min(7,Math.floor(x*8))]],
  architectures:[sine,x=>Math.round(10*sample(x))/10],
  delta:[x=>.5+.31*Math.sin(13*x),x=>Math.sin(x*106)<.7*Math.sin(13*x)?.89:.11],
  sram:[x=>.95-.09*Math.max(x-.24,0),x=>bitline(x)-.05],
  digital:[pulse,x=>.96-pulse(Math.max(0,x-.045))],
};

function path(fn:Trace){
  const points=[];
  let previous=fn(0);
  for(let i=0;i<=320;i++){
    const v=fn(i/320);
    if(i&&Math.abs(v-previous)>.19)points.push((i*1.25)+','+(139-previous*123).toFixed(1));
    points.push((i*1.25)+','+(139-v*123).toFixed(1));
    previous=v;
  }
  return 'M'+points.join(' ');
}

// Simple schematic glyphs echo the chapter without competing with the live circuit.
function CircuitMark({lesson}:{lesson:LessonId}){
  switch(lesson){
    case 'intro':case 'sampling':
      return <><path d="M8 43h23l5-8 10 16 10-16 10 16 10-16 5 8h68 M111 43v32m-19 0h38m-38 10h38m-19 0v28m-16 0h32m-26 6h20m-15 6h10"/>
        <circle cx="111" cy="43" r="3" fill="currentColor"/><circle cx="5" cy="43" r="3"/><circle cx="152" cy="43" r="3"/></>;
    case 'device':case 'mos':case 'bias':
      return <><path d="M9 83h46m0-24v48m9-54v60m0-54h37V40m0 0h41m-78 67h37v22m-15 0h30m-24 6h18m-12 6h6M101 40v-4l-6-4 12-6-12-6 6-4v-5m-14 0h28"/>
        <circle cx="101" cy="40" r="3" fill="currentColor"/><circle cx="145" cy="40" r="3"/><circle cx="6" cy="83" r="3"/></>;
    case 'digital':case 'sram':
      return <><path d="M9 76h30m0-42v84l70-42zM123 76h25"/><circle cx="116" cy="76" r="7"/><circle cx="6" cy="76" r="3"/><circle cx="151" cy="76" r="3"/></>;
    case 'dac':case 'architectures':case 'sar':case 'delta':
      return <><path d="M37 28v94l84-18V46z M121 75h31 M58 91h13V78h13V65h13"/>
        {[48,66,84,102].map(y=><path key={y} d={'M8 '+y+'H37'}/>)}</>;
    default:
      return <><path d="M9 60h36m-36 32h36m0-53 74 37-74 37zM119 76h31m-96-16h9m-9 32h9m-4.5-4.5v9"/>
        <circle cx="6" cy="60" r="3"/><circle cx="6" cy="92" r="3"/><circle cx="153" cy="76" r="3"/>
        {lesson!=='comparator'&&<><path d="M29 60V22h47m0-10v20m8-20v20m0-10h52v54"/>
          <circle cx="29" cy="60" r="2.6" fill="currentColor"/><circle cx="136" cy="76" r="2.6" fill="currentColor"/></>}
      </>;
  }
}

export const LessonSignal=memo(function LessonSignal({lesson}:{lesson:LessonId}){
  const id=useId();
  const [first,second]=traces[lesson];
  return <svg className="lesson-signal" key={lesson} viewBox="0 0 610 154" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id+'grid'} patternUnits="userSpaceOnUse" width="20" height="20" x="18" y="19">
        <path d="M20 0H0V20" stroke="#9eaeff" strokeOpacity=".18"/>
      </pattern>
      <linearGradient id={id+'line'}>
        <stop stopColor="white" stopOpacity="0"/><stop offset=".08" stopColor="white"/>
        <stop offset=".85" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/>
      </linearGradient>
      <mask id={id+'mask'} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="154">
        <rect width="400" height="154" fill={'url(#'+id+'line)'}/>
      </mask>
    </defs>
    <rect width="610" height="154" fill={'url(#'+id+'grid)'}/>
    <g stroke="#8596c2" strokeWidth="1" opacity=".64">
      <path d="M38 146V8m-4 5 4-5 4 5M8 139H424m-5-4 5 4-5 4M138 136v6m100-6v6m100-6v6M35 39h6m-6 50h6"/>
    </g>
    <g transform="translate(12)" mask={'url(#'+id+'mask)'} strokeLinecap="round" strokeLinejoin="round">
      {lesson==='opamp'&&[.17,.2,.24,.31,.47,.56].map(d=>
        <path key={d} d={path(settling(d))} stroke={d>.35?'var(--accent)':'var(--brand)'} opacity=".23"/>)}
      {[first,second].map((fn,i)=><g key={i} className="signal-trace" stroke={i?'var(--accent)':'#be96ff'}>
        <path id={id+i} d={path(fn)} strokeWidth="2.4"/>
        <use href={'#'+id+i} strokeWidth="6" opacity=".14"/>
      </g>)}
    </g>
    <g transform="translate(442)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <CircuitMark lesson={lesson}/>
    </g>
  </svg>;
});
