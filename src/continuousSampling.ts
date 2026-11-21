import type { Params } from './models.ts';

export function continuousTrackResponse(p:Params,frequencyHz:number) {
 const period=1/(p.fs*1000),acquisition=period*p.duty/100,tau=p.ron*p.cap*1e-9;
 const alpha=Math.exp(-acquisition/tau),omega=2*Math.PI*frequencyHz;
 const nr=1-alpha*Math.cos(omega*acquisition),ni=alpha*Math.sin(omega*acquisition);
 const ar=1-alpha*Math.cos(omega*period),ai=alpha*Math.sin(omega*period);
 const dr=ar-omega*tau*ai,di=ai+omega*tau*ar,denominator=dr*dr+di*di;
 const real=(nr*dr+ni*di)/denominator,imag=(ni*dr-nr*di)/denominator;
 return {gain:Math.hypot(real,imag),phase:Math.atan2(imag,real),real,imag};
}

