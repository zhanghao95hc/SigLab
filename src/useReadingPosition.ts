import { useLayoutEffect } from 'react';
import { readStored, writeStored } from './storage';
import { validateScrollPositions } from './readingState';
const positions:Record<string,number> = typeof window==='undefined'?{}:readStored('reading-scroll-v1',{},validateScrollPositions);
const explicitNavigation = 'signal-lab:reading-navigation';
export function stopRestoringReadingPosition(){window.dispatchEvent(new Event(explicitNavigation));}
export function useReadingPosition(lesson:string,tab:string,page:string){
  useLayoutEffect(()=>{
    const key=lesson+':'+tab+':'+page,target=positions[key]??0;let restoring=true,saveTimer:ReturnType<typeof setTimeout>|undefined;
    const restore=()=>{if(restoring)window.scrollTo({top:Math.min(target,document.documentElement.scrollHeight-innerHeight),behavior:'instant'});};
    const observer=new ResizeObserver(restore);observer.observe(document.querySelector('main')!);
    const save=()=>{if(restoring)return;positions[key]=Math.max(0,window.scrollY);clearTimeout(saveTimer);saveTimer=setTimeout(()=>writeStored('reading-scroll-v1',positions),200);};
    const stop=()=>{restoring=false;observer.disconnect();};restore();
    const timer=setTimeout(stop,800);
    window.addEventListener('scroll',save,{passive:true});window.addEventListener('wheel',stop,{passive:true});window.addEventListener('touchstart',stop,{passive:true});window.addEventListener('pointerdown',stop,{passive:true});window.addEventListener('keydown',stop);window.addEventListener(explicitNavigation,stop);
    return()=>{clearTimeout(timer);clearTimeout(saveTimer);observer.disconnect();writeStored('reading-scroll-v1',positions);window.removeEventListener('scroll',save);window.removeEventListener('wheel',stop);window.removeEventListener('touchstart',stop);window.removeEventListener('pointerdown',stop);window.removeEventListener('keydown',stop);window.removeEventListener(explicitNavigation,stop);};
  },[lesson,tab,page]);
}
