import type { SimulationProvenance } from '../simulationProvenance';
import '../simulation-provenance.css';

export function SimulationProvenanceDetails({ provenance }: { provenance?: SimulationProvenance }) {
 return <details className="simulation-provenance" aria-label="仿真版本记录">
  <summary>仿真版本与执行环境</summary>
  {provenance ? <dl>
   <dt>求解器</dt><dd>{provenance.solver.name === 'ngspice' ? 'ngspice' : '行为级引擎'} · {provenance.solver.version ?? '版本未识别'}</dd>
   <dt>器件与模型协议</dt><dd>{provenance.modelVersion}</dd>
   <dt>测量协议</dt><dd>{provenance.measurementVersion}</dd>
   <dt>随机抽样协议</dt><dd>{provenance.samplingVersion}</dd>
   <dt>课程版本</dt><dd>{provenance.courseVersion}</dd>
   <dt>构建标识</dt><dd>{provenance.buildId}</dd>
   <dt>执行平台</dt><dd>{provenance.platform ?? '未保存'}</dd>
  </dl> : <p>此记录未保存执行版本。</p>}
 </details>;
}
