import { createContext, useContext } from 'react';
import type { Params } from '../models';
import { sameParams } from '../explorations';
export const ExplorationContext = createContext<{
  title: string; a: Params; b: Params; current: Params;
  onParams: (p: Params) => void; onBack: () => void;
} | null>(null);
export function ExplorationDock() {
  const experiment = useContext(ExplorationContext);
  if (!experiment) return null;
  const { title, a, b, current, onParams, onBack } = experiment;
  return <div className="exploration-dock" role="group" aria-label="图表旁实验控制"><span>正在探索 · <strong>{title}</strong></span><div><button aria-pressed={sameParams(current, a)} onClick={() => onParams(a)}>A 参考</button><button aria-pressed={sameParams(current, b)} onClick={() => onParams(b)}>B 试验</button><button className="text-button" onClick={onBack}>返回问题与解释 ↑</button></div></div>;
}
