import { readCourseMos } from './courseMos.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir,mkdtemp,writeFile,readFile,rm } from 'node:fs/promises';
import path from 'node:path';
import { validateBiasConfig } from '../src/biasGenerator.ts';
import { makeBiasGeneratorNetlist } from '../src/biasGeneratorNetlist.ts';
import type { BiasGeneratorResult } from '../src/biasGeneratorNetlist.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run=promisify(execFile),runtime=spiceRuntime;
export async function simulateBiasGenerator(input:unknown,executable?:string|null):Promise<BiasGeneratorResult> {
  const config=validateBiasConfig(input),netlist=makeBiasGeneratorNetlist(config),engine=executable??await findSpice();
  if(!engine)throw new Error('未找到 ngspice');
  await mkdir(runtime,{recursive:true});const dir=await mkdtemp(path.join(runtime,'bias-generator-'));let log='';
  try {
    await writeFile(path.join(dir,'bias.cir'),netlist);
    const {stdout,stderr}=await run(engine,['-b','bias.cir'],{cwd:dir,windowsHide:true,timeout:15000,maxBuffer:1024*1024});
    log='[stdout]\n'+stdout+'\n[stderr]\n'+stderr;
    if(/simulation\(s\) aborted|timestep too small|fatal error|Error on line/i.test(log))throw new Error('偏置产生仿真提前结束');
    const read=async(file:string)=> (await readFile(path.join(dir,file),'utf8')).split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number)).filter(r=>r.length===4&&r.every(Number.isFinite));
    const sweep=await read('bias-dc.dat');if(sweep.length<80)throw new Error('偏置扫描数据不完整');
    const waveform=config.mode==='diode'?await read('bias-tran.dat'):null;
    if(waveform&&waveform.at(-1)![0]<2.99e-6)throw new Error('偏置再建立波形不完整');
    const value=(name:string)=>{const row=stdout.split(/\r?\n/).find(s=>s.trim().toLowerCase().startsWith(name+' ='));const n=row?Number(row.split('=')[1]):NaN;if(!Number.isFinite(n))throw new Error('缺少偏置工作点 '+name);return n;};
    const names=['v(gate)','v(sr)','@mgen[id]','@mmain[id]','@mgen[vgs]','@mmain[vgs]','@mgen[vds]','@mmain[vds]','@mgen[vbs]','@mmain[vbs]'];
    if(config.mode==='replica')names.push('v(dr)');
    const op=Object.fromEntries(names.map(n=>[n,value(n)]));
    return {mosSnapshot:await readCourseMos(dir,netlist),config,op,sweep,waveform:waveform?.filter((_,i)=>i%10===0||i===waveform.length-1)??null,log,netlist,engine:'ngspice · replica bias bench',at:new Date().toISOString()};
  }catch(e){const x=e as {message?:string;stdout?:string;stderr?:string};throw new SpiceSimulationError(x.message??'偏置产生仿真失败',log+(x.stdout??'')+(x.stderr??''));}
  finally{await rm(dir,{recursive:true,force:true});}
}
