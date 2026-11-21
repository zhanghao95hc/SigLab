import type { ComponentPropsWithoutRef,ReactNode } from 'react';
import { Fragment } from 'react';
import { useSessionScope,useStoredSessionState } from '../useSessionState';
import { validateReadingOpen } from '../readingState';
type Child=ReactNode|((open:boolean)=>ReactNode);
type Props=Omit<ComponentPropsWithoutRef<'details'>,'open'|'onToggle'|'name'|'children'>&{stateKey:string;initialOpen?:boolean;children:Child|Child[]};
export function RetainedDetails({stateKey,initialOpen=false,children,...props}:Props){
 const scope=useSessionScope(),[states,setStates]=useStoredSessionState<Record<string,boolean>>('@reading-open','reading-open-v1',{},validateReadingOpen),key=scope+':'+stateKey,open=states[key]??initialOpen;
 const render=(child:Child)=>typeof child==='function'?child(open):child;
 return <details {...props} open={open} onToggle={e=>{const next=e.currentTarget.open;setStates(prior=>(prior[key]??initialOpen)===next?prior:{...prior,[key]:next});}}>{Array.isArray(children)?children.map((child,i)=><Fragment key={i}>{render(child)}</Fragment>):render(children)}</details>;
}
