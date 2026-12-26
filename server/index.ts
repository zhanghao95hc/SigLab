
import { ProjectArchives } from './projectArchive.ts';
import { projectArchiveLimit } from '../src/projectArchive.ts';
import { simulationProvenance } from './simulationProvenance.ts';
import { createSimulationProvenance } from '../src/simulationProvenance.ts';
import { estimateSchematicMemory,localMemoryBudget } from './simulationResources.ts';
import { SimulationQueue, QueueFull } from './simulationQueue.ts';
import type { SimulationJob } from './simulationQueue.ts';
import { planSramVariation, validateVariation } from '../src/sramVariation.ts';
import type { VariationResult } from '../src/sramVariation.ts';
import { randomUUID } from 'node:crypto';
import { simulateFoldedPerformance } from './foldedPerformanceSpice.ts';
import { simulateContinuousSampling } from './samplingContinuousSpice.ts';
import { simulateCourseValidation } from './courseValidation.ts';
import { validatePerformanceConfig } from '../src/foldedPerformance.ts';
import { validateNoiseConfig } from '../src/noise.ts';
import { validateMosNumerics } from '../src/mosNumerics.ts';
import { simulateCourseReference } from './courseReferenceSpice.ts';
import { validateSchematic } from '../src/schematic.ts';
import { simulateSchematic } from './schematicSpice.ts';
import { verifyBuildManifest } from '../scripts/build-manifest.mjs';
import { buildId, courseVersion } from '../src/buildInfo.ts';
import { simulateColumn } from './sramColumnSpice.ts';
import { validateColumn } from '../src/sramColumn.ts';
import { validateFoldedCmfbMode } from '../src/foldedMosCmfb.ts';
import { simulateBiasSystem } from './biasSystemSpice.ts';
import { validateBiasSystem } from '../src/biasSystem.ts';
import http from 'node:http';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { findSpice, simulate, SpiceSimulationError, spiceRuntime } from './spice.ts';
import { validateParams } from '../src/models.ts';
import { validateMosDesign } from '../src/mosDesign.ts';
import { validateMosStimulus } from '../src/mosStimulus.ts';
import { validateSpiceCircuit } from '../src/spiceTypes.ts';
import { simulateCmfb } from './cmfbSpice.ts';
import { validateCmfb } from '../src/cmfb.ts';
import { simulateSram } from './sramSpice.ts';
import { simulateSramVariation } from './sramVariationSpice.ts';
import { simulatePeripheral } from './sramPeripheralSpice.ts';
import { validatePeripheral } from '../src/sramPeripheral.ts';
import { simulateDigital } from './digitalSpice.ts';
import { simulateFolded } from './foldedSpice.ts';
import { simulateBiasGenerator } from './biasGeneratorSpice.ts';
import { validateGeneratedBiasMode,validateBiasConfig } from '../src/biasGenerator.ts';
import { maxParallelSimulations, schematicBatchRequestLimit, schematicRequestLimit, validateParallelism } from '../src/simulationBatch.ts';
import { streamSchematicBatch } from './schematicBatch.ts';
import { validateBatchCell, validateRetryMode, WorkbenchBatches } from './workbenchBatches.ts';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const production = process.argv.includes('--production');
// Fail before probing engines, opening user databases or binding a port.
const webBuildId = production ? verifyBuildManifest(root).buildId : null;
const port = Number(process.env.PORT || 5173);
const engine = await findSpice();
const provenance = engine ? await simulationProvenance(engine) : createSimulationProvenance({name:'ngspice',version:null}, {}, process.platform+'-'+process.arch);
let vite:import('vite').ViteDevServer|null=null;
const queue = new SimulationQueue(maxParallelSimulations, maxParallelSimulations * 2,{memory:localMemoryBudget});
const workbenchBatches = new WorkbenchBatches(path.resolve(process.env.SIGNAL_LAB_DATA||spiceRuntime,`workbench-batches-${port}.sqlite`),queue,
  async(graph,noise)=>({...await simulateSchematic(graph,engine,noise),provenance}),provenance);
const projectArchives = new ProjectArchives(path.join(spiceRuntime,'project-archives-'+port),workbenchBatches);
const recommendedParallelism = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
const variations = new Map<string, SimulationJob<VariationResult>>();
const routes = [
  '/api/course-validation', '/api/course-reference', '/api/schematic', '/api/schematic-noise', '/api/folded-performance',
  '/api/spice', '/api/sampling-continuous', '/api/cmfb', '/api/sram', '/api/sram-variation', '/api/sram-peripheral',
  '/api/digital', '/api/folded', '/api/bias-generator', '/api/sram-column', '/api/bias-system',
];
const variationRoute = '/api/sram-variation/jobs';
const schematicBatchRoute = '/api/schematic/batch';
const workbenchBatchesRoute = '/api/workbench/batches';
const projectArchiveRoute = '/api/project-archive';
const workbenchBatchItem = /^\/api\/workbench\/batches\/([a-f0-9-]{36})(?:\/(stop|retry|append|runs)(?:\/([a-f0-9-]{36}))?)?$/;

function diagnostic(error: unknown) {
  return { provenance, error: error instanceof Error ? error.message : '仿真失败', ...(error instanceof SpiceSimulationError ? { log:error.log, stage:error.stage, netlist:error.netlist } : {stage:error instanceof QueueFull?'request':'validation'}) };
}
function variationStatus(id: string, job: SimulationJob<VariationResult>) {
  return {
    id, state: job.state, total: job.total, done: job.done, position: queue.position(job),
    stopping: job.state === 'running' && job.controller.signal.aborted, queue: queue.summary(),
    ...(job.result ? { result: job.result } : {}),
    ...(job.state === 'failed' ? diagnostic(job.error) : {}),
  };
}
function retainVariationJobs() {
  for (const [id, job] of variations) if (job.finishedAt && Date.now() - job.finishedAt > 20 * 60_000) variations.delete(id);
  if (variations.size >= 24) {
    const oldest = [...variations].filter(([, job]) => job.finishedAt).sort(([, a], [, b]) => a.finishedAt - b.finishedAt)[0];
    if (oldest) variations.delete(oldest[0]);
  }
}

async function simulateEndpoint(route: string, data: Record<string, unknown>) {
  const result = await simulateRawEndpoint(route,data);
  // Fixture changes are versioned without invalidating unrelated schematic batches.
  const fixture = route === '/api/sampling-continuous' ? 'continuous-clock-v3' : route === '/api/sram-column' ? 'sram-column-v3' : null;
  const current = fixture ? {...provenance,modelVersion:provenance.modelVersion+'/'+fixture} : provenance;
  return {...result, provenance:'provenance' in result ? result.provenance : current};
}

async function simulateRawEndpoint(route: string, data: Record<string, unknown>) {
  switch (route) {
    case '/api/course-validation': return simulateCourseValidation(data,simulateEndpoint);
    case '/api/sampling-continuous': return simulateContinuousSampling(data.params,engine);
    case '/api/course-reference': return simulateCourseReference(data.kind, data.params, engine);
    case '/api/schematic':
    case '/api/schematic-noise':
      return simulateSchematic(validateSchematic(data.graph), engine, route === '/api/schematic-noise' ? validateNoiseConfig(data.config) : undefined);
    case '/api/bias-system': return simulateBiasSystem(validateBiasSystem(data.config), engine);
    case '/api/sram-column': return simulateColumn(validateColumn(data.config), engine);
    case '/api/bias-generator': return simulateBiasGenerator(validateBiasConfig(data.config), engine);
    case '/api/folded-performance': return simulateFoldedPerformance(validateParams('folded', data.params), validatePerformanceConfig(data.config), engine);
    case '/api/folded': return simulateFolded(validateParams('folded', data.params), engine, validateGeneratedBiasMode(data.biasMode), validateFoldedCmfbMode(data.cmfbMode));
    case '/api/digital': return simulateDigital(validateParams('digital', data.params), engine);
    case '/api/sram-peripheral': return simulatePeripheral(validatePeripheral(data.config), engine);
    case '/api/sram-variation': return simulateSramVariation(data.params, data.config, data.index, engine);
    case '/api/sram': return simulateSram(validateParams('sram', data.params), engine);
    case '/api/cmfb': return simulateCmfb(validateCmfb(data.config), engine);
    default: {
      const id = data.id;
      if (id !== 'intro' && id !== 'sampling' && id !== 'mos' && id !== 'opamp') throw Error('仅支持已定义的模拟实验');
      const params = validateParams(id, data.params);
      const circuit = validateSpiceCircuit(id, data.circuit);
      if (circuit !== 'opamp-mos') {
        if (data.numerics !== undefined) throw Error('当前电路不支持 MOS 精度设置');
        if (data.design !== undefined) throw Error('当前电路不支持 MOS 设计参数');
        if (data.stimulus !== undefined) throw Error('当前电路不支持 MOS 输入激励');
        return simulate(id, params, engine, circuit);
      }
      return simulate(id, params, engine, circuit, validateMosDesign(data.design), validateMosStimulus(data.stimulus), validateMosNumerics(data.numerics));
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1:' + port);
  const route = url.pathname;
  const json = (code: number, body: unknown) => {
    if (res.destroyed) return;
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(body));
  };
  if (route.startsWith('/api/')) {
    const hosts = ['127.0.0.1:' + port, 'localhost:' + port];
    if (!hosts.includes(req.headers.host || '') || (req.headers.origin && !hosts.some(host => req.headers.origin === 'http://' + host))) return json(403, { error: '仅允许本地同源请求' });
    if (route === '/api/health' && req.method === 'GET') return json(200, { app: 'signal-lab', version: courseVersion, buildId, webBuildId, buildMatched:production?webBuildId===buildId:null, mode:production?'production':'development', spice: Boolean(engine), engine: engine ? 'ngspice' : null, pvtMismatch:true, provenance, storage:workbenchBatches.storageUsage(), nodeRssBytes:process.memoryUsage().rss, queue: queue.summary(), recommendedParallelism });
    const archiveDownload = /^\/api\/project-archive\/([a-f0-9-]{36})$/.exec(route);
    if (archiveDownload && req.method === 'GET') {
      try { await projectArchives.download(archiveDownload[1],res); }
      catch(error) { if(!res.headersSent)json(400,diagnostic(error));else res.destroy(); }
      return;
    }
    if (route === projectArchiveRoute+'/preview' && req.method === 'POST') {
      try { return json(200,await projectArchives.preview(req)); }
      catch(error) { return json(400,diagnostic(error)); }
    }
    const jobMatch = /^\/api\/sram-variation\/jobs\/([a-f0-9-]{36})(\/cancel)?$/.exec(route);
    if (jobMatch) {
      const [, id, cancel] = jobMatch, job = variations.get(id);
      if (!job || (job.finishedAt && Date.now() - job.finishedAt > 20 * 60_000)) return json(404, { error: '找不到 SRAM 任务，服务可能已重启。' });
      if (cancel && req.method === 'POST') queue.cancel(job);
      else if (cancel || req.method !== 'GET') return json(405, { error: '请求方法无效' });
      return json(200, variationStatus(id, job));
    }
    const managed = workbenchBatchItem.exec(route);
    if ((route===workbenchBatchesRoute||managed) && req.method==='GET') {
      try{
        if(!managed)return json(200,workbenchBatches.list(validateBatchCell(url.searchParams.get('cell'))));
        const [,id,action,runId]=managed;
        const data=action==='runs'?workbenchBatches.runs(id,runId):action?null:workbenchBatches.get(id);
        return data?json(200,data):json(404,{error:'找不到此批次或操作'});
      }catch(error){return json(400,diagnostic(error));}
    }
    if ((!routes.includes(route) && route!==projectArchiveRoute && route!==projectArchiveRoute+'/restore' && route!==projectArchiveRoute+'/status' && route !== variationRoute && route !== schematicBatchRoute && route!==workbenchBatchesRoute && !managed) || req.method !== 'POST') return json(404, { error: '接口不存在' });
    const limit = route === projectArchiveRoute ? projectArchiveLimit : route === schematicBatchRoute || route===workbenchBatchesRoute ? schematicBatchRequestLimit :
      ['/api/schematic','/api/schematic-noise'].includes(route) ? schematicRequestLimit : 16384;
    const chunks: Buffer[] = [];
    let bytes = 0;
    try {
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > limit) { json(413, { error: '请求过大' }); return; }
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('请求格式无效');
      if(route===projectArchiveRoute)return json(200,await projectArchives.create(data));
      if(route===projectArchiveRoute+'/restore')return json(200,projectArchives.restore(data.token));
      if(route===projectArchiveRoute+'/status')return json(200,projectArchives.status(data.token));
      if(route===workbenchBatchesRoute){
        if(!engine)throw Error('未找到 ngspice，请检查本地引擎。');
        return json(202,workbenchBatches.start(data));
      }
      if(managed){
        const [,id,action,runId]=managed;
        if(runId||action!=='stop'&&action!=='retry'&&action!=='append')return json(405,{error:'请求方法无效'});
        if(action!=='stop'&&!engine)throw Error('未找到 ngspice，请检查本地引擎。');
        const status=action==='stop'?workbenchBatches.stop(id):action==='append'?workbenchBatches.appendPvt(id,data.targets,validateParallelism(data.parallelism)):workbenchBatches.retry(id,validateRetryMode(data.mode),validateParallelism(data.parallelism));
        return status?json(200,status):json(404,{error:'找不到此批次'});
      }
      if (route === schematicBatchRoute) {
        return await streamSchematicBatch(data.graphs, res, queue, graph=>simulateEndpoint('/api/schematic',{graph}), diagnostic);
      }
      if (route === variationRoute) {
        const params = validateParams('sram', data.params), config = validateVariation(data.config);
        const cases = planSramVariation(params, config);
        const index = data.index;
        if (index !== undefined && (!Number.isInteger(index) || !cases[index])) throw Error('所选 SRAM 样本不存在');
        retainVariationJobs();
        const id = randomUUID();
        const job = queue.submit<VariationResult>(async control => ({...await simulateSramVariation(params, config, index, engine, control),provenance}), index === undefined ? cases.length : 1);
        variations.set(id, job);
        void job.completion.catch(() => {});
        return json(202, variationStatus(id, job));
      }
      if (res.destroyed) return;
      const estimatedBytes=(route==='/api/schematic'||route==='/api/schematic-noise')?estimateSchematicMemory(validateSchematic(data.graph)):undefined;
      const job = queue.submit(() => simulateEndpoint(route, data),1,estimatedBytes);
      const disconnect = () => queue.cancel(job, true);
      res.once('close', disconnect);
      try { return json(200, await job.completion); }
      finally { res.off('close', disconnect); }
    } catch (error) { return json(error instanceof QueueFull ? 429 : 400, diagnostic(error)); }
  }

  if (vite) return vite.middlewares(req, res, () => { res.writeHead(404); res.end(); });
  try {
    const dist = path.join(root, 'dist');
    let target = path.resolve(dist, '.' + decodeURIComponent(url.pathname));
    if (!target.startsWith(dist + path.sep) && target !== dist) { res.writeHead(403); return res.end(); }
    if (!path.extname(target)) target = path.join(dist, 'index.html');
    const data = await readFile(target);
    const type: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': type[path.extname(target)] || 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
vite = production ? null : await (await import('vite')).createServer({ root, server: { middlewareMode: true, hmr:{server} }, appType: 'spa' });
server.listen(port, '127.0.0.1', () => console.log(`Signal Lab: http://127.0.0.1:${port} | SPICE ${engine ? 'ready' : 'not found'}`));
process.on('SIGINT', () => { vite?.close(); server.close(); process.exit(0); });
