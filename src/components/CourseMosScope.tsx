import { createContext,useContext,useMemo,useState,useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { courseMosDevices,courseMosCircuitKey } from '../courseMos';
import type { MosInstance } from '../schematic';
import { subscribeCourseMos,getCourseMos,courseMosSource } from '../courseMosStore';
import { postSimulation } from '../simulationRequest';
import type { SimulationEndpoint } from '../simulationRequest';
import { MosOperatingPointWindow } from './MosOperatingPointWindow';

export type CourseMosBinding={endpoint:SimulationEndpoint;payload:unknown;netlist:string;aliases?:Record<string,string>};
type Context={points?:import('../courseMos').CourseMosSnapshot['mosOperatingPoints'];devices:Map<string,MosInstance>;inspect:(id:string)=>void;aliases:Record<string,string>;active:string|null};
const CourseMos=createContext<Context|null>(null);
export const useCourseMosContext=()=>useContext(CourseMos);

export function CourseMosScope({endpoint,payload,netlist,aliases={},children}:CourseMosBinding&{children:ReactNode}){
 const [active,setActive]=useState<string|null>(null),source=courseMosSource(endpoint,payload);
 const state=useSyncExternalStore(subscribeCourseMos,()=>getCourseMos(source));
 const devices=useMemo(()=>courseMosDevices(netlist),[netlist]),key=useMemo(()=>courseMosCircuitKey(netlist),[netlist]);
 const byName=useMemo(()=>new Map(devices.map(d=>[d.path.toLowerCase(),d])),[devices]);
 const snapshot=state.runs.find(r=>r.circuitKey===key)||state.runs[0]||null,stale=!!snapshot&&snapshot.circuitKey!==key;
 const value:Context={points:!stale&&!state.error&&!state.pending?snapshot?.mosOperatingPoints:undefined,devices:byName,aliases,active,inspect:id=>{const d=byName.get((aliases[id]||id).toLowerCase());if(d)setActive(d.path);}};
 return <CourseMos.Provider value={value}>{children}{active&&<MosOperatingPointWindow path={active} result={snapshot?{...snapshot,analysis:{kind:snapshot.point.kind}}:null} pendingDevice={byName.get(active.toLowerCase())?.device} stale={stale} busy={state.pending>0} failed={!!state.error} errorMessage={state.error} log={state.error?state.log:snapshot?state.logs[snapshot.circuitKey]:null} onRun={()=>{void postSimulation(endpoint,payload).catch(()=>{});}} onSelect={setActive} onClose={()=>setActive(null)}/>}</CourseMos.Provider>;
}
