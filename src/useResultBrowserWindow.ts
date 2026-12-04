import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react';
import { notifyElementAdoption } from './observeElementWidth';

export function useResultBrowserWindow(){
 const [host]=useState(()=>document.createElement('div'));
 const [mode,setMode]=useState<'closed'|'popup'|'embedded'>('closed');
 const [blocked,setBlocked]=useState(false);
 const popup=useRef<Window|null>(null),mount=useRef<HTMLDivElement>(null),parking=useRef<HTMLDivElement>(null);
 const cleanup=useRef<(()=>void)|null>(null),name=useRef('siglab-results-'+crypto.randomUUID());
 const park=useCallback(()=>{if(parking.current){parking.current.appendChild(host);notifyElementAdoption();}},[host]);
 const detach=useCallback(()=>{cleanup.current?.();cleanup.current=null;park();popup.current=null;},[park]);
 const close=useCallback(()=>{const child=popup.current;detach();if(child&&!child.closed)child.close();setBlocked(false);setMode('closed');},[detach]);
 const embed=useCallback(()=>{const child=popup.current;detach();if(child&&!child.closed)child.close();if(mount.current){mount.current.appendChild(host);notifyElementAdoption();}setBlocked(false);setMode('embedded');},[detach,host]);
 const open=useCallback((preferEmbedded=false)=>{
  if(preferEmbedded){embed();return;}
  if(popup.current&&!popup.current.closed){setMode('popup');popup.current.focus();return;}
  let child:Window|null=null;
  try{child=window.open('about:blank',name.current,'popup=yes,width=1320,height=880,resizable=yes,scrollbars=yes');}catch{/* Fall back to a separate in-page result surface. */}
  if(!child){setBlocked(true);setMode('embedded');return;}
  const doc=child.document;doc.title='Signal Lab · 结果浏览器';doc.documentElement.lang='zh-CN';doc.body.className='result-browser-document';
  for(const attr of [...document.documentElement.attributes])if(attr.name!=='lang')doc.documentElement.setAttribute(attr.name,attr.value);
  const base=doc.createElement('base');base.href=window.location.href;doc.head.appendChild(base);
  const syncStyles=()=>{doc.head.querySelectorAll('[data-result-style]').forEach(node=>node.remove());for(const source of document.head.querySelectorAll('style,link[rel="stylesheet"]')){const clone=source.cloneNode(true) as HTMLElement;clone.setAttribute('data-result-style','');doc.head.appendChild(clone);}};
  syncStyles();const observer=new MutationObserver(syncStyles);observer.observe(document.head,{childList:true,subtree:true,characterData:true,attributes:true});
  const onClose=()=>{detach();setMode('closed');};child.addEventListener('beforeunload',onClose);
  cleanup.current=()=>{observer.disconnect();child?.removeEventListener('beforeunload',onClose);};popup.current=child;doc.body.appendChild(host);notifyElementAdoption();setBlocked(false);setMode('popup');child.focus();
 },[detach,embed,host]);
 useLayoutEffect(()=>{if(mode==='embedded'){mount.current?.appendChild(host);notifyElementAdoption();}else if(mode==='closed')park();},[mode,host,park]);
 useEffect(()=>{const parentClosing=()=>{cleanup.current?.();popup.current?.close();popup.current=null;};window.addEventListener('pagehide',parentClosing);window.addEventListener('beforeunload',parentClosing);return()=>{window.removeEventListener('pagehide',parentClosing);window.removeEventListener('beforeunload',parentClosing);parentClosing();host.remove();};},[host]);
 const focusMain=useCallback(()=>window.focus(),[]);
 return {host,mode,blocked,open,close,embed,mount,parking,focusMain};
}
