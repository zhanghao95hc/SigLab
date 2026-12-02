import { symbolSize } from './schematic.ts';
import type { Schematic,Position } from './schematic.ts';
import { pinPositions,wireRoute,labelAnchor } from './schematicGeometry.ts';
export type View = { x: number; y: number; w: number; h: number };
export const initialView: View = { x: 80, y: 20, w: 820, h: 500 };
const minViewWidth=80,maxViewWidth=4000;
export function zoomView(view: View, factor: number, anchor: Position = { x: .5, y: .5 }): View {
 const width = Math.max(minViewWidth, Math.min(Math.max(view.w, maxViewWidth), view.w * factor));
 if (width === view.w) return view;
 const height = view.h * width / view.w;
 return { x: view.x + (view.w - width) * anchor.x, y: view.y + (view.h - height) * anchor.y, w: width, h: height };
}

export function clampToCanvas(canvas: SVGSVGElement, x: number, y: number) {
 const bounds = canvas.getBoundingClientRect();
 return { clientX: Math.max(bounds.left, Math.min(bounds.right, x)), clientY: Math.max(bounds.top, Math.min(bounds.bottom, y)) };
}
export function fittedView(target:Schematic):View {
  if (!target.devices.length) return initialView;
  const targetPositions=pinPositions(target.devices);
  const bounds:Position[]=[...target.devices.flatMap(d=>{const size=symbolSize(d),x=Math.max(90,size.width/2+30),y=Math.max(80,size.height/2+30);return[{x:d.x-x,y:d.y-y},{x:d.x+x+60,y:d.y+y}];}),...target.wires.flatMap(w=>wireRoute(w,targetPositions)),...(target.labels||[]).flatMap(l=>{const a=labelAnchor(l,target,targetPositions);return a?[{x:a.x+l.dx-12,y:a.y+l.dy-20},{x:a.x+l.dx+l.name.length*8+12,y:a.y+l.dy+12}]:[];})];
  const xs=bounds.map(p=>p.x),ys=bounds.map(p=>p.y),width=Math.max(700,Math.max(...xs)-Math.min(...xs)+60),height=Math.max(420,Math.max(...ys)-Math.min(...ys)+60),w=Math.max(width,height*1.64);
  return{x:(Math.max(...xs)+Math.min(...xs)-w)/2,y:(Math.max(...ys)+Math.min(...ys)-w/1.64)/2,w,h:w/1.64};
 }
