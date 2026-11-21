import { createContext, useState } from 'react';
import type { ReactNode } from 'react';
export const LinkedPlotCursor = createContext<{positions: Record<string, number>; update: (group: string, x: number | null) => void} | null>(null);
export function LinkedPlots({ children }: { children: ReactNode }) {
  const [positions,setPositions]=useState<Record<string,number>>({});
  return <LinkedPlotCursor.Provider value={{positions,update:(group,x)=>setPositions(p=>{const next={...p};if(x===null)delete next[group];else next[group]=x;return next;})}}>{children}</LinkedPlotCursor.Provider>;
}
