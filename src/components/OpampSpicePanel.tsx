import { useSessionState } from '../useSessionState';
import type { MosNumerics } from '../mosNumerics';
import type { MosStimulus } from '../mosStimulus';
import type { MosDesign } from '../mosDesign';
import type { Params } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import { SpicePanel } from './SpicePanel';
import { OpampMosSpice } from './OpampMosSpice';

export function OpampSpicePanel({ page, ...props }: { page:'spice'|'mos-sweep'|'fair-power'; params: Params; connection: SpiceConnection; design: MosDesign; numerics: MosNumerics; onNumerics: (n: MosNumerics) => void; stimulus: MosStimulus; onStimulus: (s: MosStimulus) => void; onDesign: (d: MosDesign) => void; onParams: (p: Params) => void }) {
  const [model, setModel] = useSessionState<'mos' | 'macro'>("OpampSpicePanel:OpampSpicePanel:model", 'mos');
  const mos=<OpampMosSpice {...props} page={page} onOpenSpice={()=>{setModel('mos');location.hash='#opamp/lab/spice';}}/>;
  if(page!=='spice')return mos;
  return <div className="opamp-spice-workspace">
    <section className="panel spice-model-selector"><h2>选择仿真电路</h2><div className="button-row" role="group" aria-label="运放 SPICE 仿真层级">
      <button aria-pressed={model === 'mos'} className={model === 'mos' ? 'primary' : ''} onClick={() => setModel('mos')}>MOS 管级</button>
      <button aria-pressed={model === 'macro'} className={model === 'macro' ? 'primary' : ''} onClick={() => setModel('macro')}>gm-R-C 宏模型</button>
    </div><p>管级仿真从 MOS 工作点提取小信号网络核对 AC。固定 gm-R-C 宏模型用于对照推导。</p></section>
    {model==='mos'?mos:<SpicePanel lesson="opamp" params={props.params} connection={props.connection}/>}
  </div>;
}
