// Rebind observers when a persistent result surface is adopted by another window.
const adoptionListeners=new Set<()=>void>();
// Notify synchronously before a closing window can discard pending mutations.
export function notifyElementAdoption(){for(const bind of adoptionListeners)bind();}
export function observeElementWidth(target:HTMLElement|null,onWidth:(width:number)=>void){
 let owner:Document|null=null,resize:ResizeObserver|undefined;
 const bind=()=>{
  if(!target||target.ownerDocument===owner)return;
  resize?.disconnect();owner=target.ownerDocument;
  const Observer=owner.defaultView?.ResizeObserver??ResizeObserver;
  resize=new Observer(entries=>onWidth(entries[0].contentRect.width));resize.observe(target);
  // useResultBrowserWindow notifies every portal move. Observing document-wide
  // mutations per track would also wake every chart on each cursor readout.
  onWidth(target.getBoundingClientRect().width);
 };
 adoptionListeners.add(bind);bind();return()=>{adoptionListeners.delete(bind);resize?.disconnect();};
}
