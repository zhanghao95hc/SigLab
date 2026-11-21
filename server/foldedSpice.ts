import { readCourseMos } from './courseMos.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir,mkdtemp,writeFile,readFile,rm } from 'node:fs/promises';
import path from 'node:path';
import { validateParams } from '../src/models.ts';
import { foldedDevices } from '../src/folded.ts';
import { makeFoldedNetlist } from '../src/foldedNetlist.ts';
import type { FoldedSpiceResult } from '../src/foldedNetlist.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
import { validateGeneratedBiasMode } from '../src/biasGenerator.ts';
import { validateFoldedCmfbMode,mosCmfbDevices } from '../src/foldedMosCmfb.ts';
const run=promisify(execFile),runtime=spiceRuntime;
export async function simulateFolded(input:unknown,executable?:string|null,inputMode:unknown='ideal',inputCmfbMode:unknown='behavioral'):Promise<FoldedSpiceResult> {
  const biasMode=validateGeneratedBiasMode(inputMode),cmfbMode=validateFoldedCmfbMode(inputCmfbMode),params=validateParams('folded',input),netlist=makeFoldedNetlist(params,.5,biasMode,cmfbMode),engine=executable??await findSpice();
  if(!engine)throw new Error('未找到 ngspice，请重新检查本地引擎连接。');
  await mkdir(runtime,{recursive:true});const dir=await mkdtemp(path.join(runtime,'folded-'));let log='';
  try {
    const once=async(step:number)=>{
      await writeFile(path.join(dir,'folded.cir'),makeFoldedNetlist(params,step,biasMode,cmfbMode));
      const {stdout,stderr}=await run(engine,['-b','folded.cir'],{cwd:dir,windowsHide:true,timeout:15000,maxBuffer:1024*1024});
      log+=`\n[maxstep=${step} ns stdout]\n${stdout}\n[stderr]\n${stderr}`;
      if(/simulation\(s\) aborted|timestep too small|fatal error|Error on line/i.test(stdout+'\n'+stderr))throw new Error('SPICE 仿真提前结束。');
      const rows=(await readFile(path.join(dir,'folded-tran.dat'),'utf8')).split(/\r?\n/).map(l=>l.trim().split(/\s+/).map(Number)).filter(r=>r.length===7&&r.every(Number.isFinite));
      if(rows.length<100||rows.at(-1)![0]<7.99e-6)throw new Error('折叠共源共栅瞬态数据不完整。');
      return {stdout,rows};
    };
    const coarse=await once(.5),fine=await once(.25);
    const value=(name:string)=>{const line=fine.stdout.split(/\r?\n/).find(l=>l.trim().toLowerCase().startsWith(name.toLowerCase()+' ='));const n=line?Number(line.split('=')[1]):NaN;if(!Number.isFinite(n))throw new Error('工作点缺少 '+name);return n;};
    const op=Object.fromEntries(['outp','outn','sense','vbn','fxl','fxr','nsl','nsr','tail','vbp','vbpc','vbnc'].map(n=>[n,value('v('+n+')')]));
    const devices=[...foldedDevices(params).map(d=>d.id),...(cmfbMode==='mos'?mosCmfbDevices.map(d=>d[0]):[])].map(id=>{const prefix='@'+id.toLowerCase();return {id,current:value(prefix+'[id]'),gm:value(prefix+'[gm]'),margin:Math.abs(value(prefix+'[vds]'))-Math.abs(value(prefix+'[vdsat]'))};});
    let at=0,error=0;
    for(const a of coarse.rows){while(at+1<fine.rows.length&&fine.rows[at+1][0]<a[0])at++;const b=fine.rows[at],c=fine.rows[at+1]??b;const fraction=c[0]===b[0]?0:(a[0]-b[0])/(c[0]-b[0]);for(let i=1;i<=6;i++)error=Math.max(error,Math.abs(a[i]-(b[i]+fraction*(c[i]-b[i]))));}
    const mosSnapshot=await readCourseMos(dir,makeFoldedNetlist(params,.25,biasMode,cmfbMode));
    let loops:FoldedSpiceResult['loops'];
    if(cmfbMode==='mos'){
      const ac=async(analysis:'cmac'|'dmac')=>{await writeFile(path.join(dir,'loop.cir'),makeFoldedNetlist(params,.5,biasMode,cmfbMode,analysis));const{stdout,stderr}=await run(engine,['-b','loop.cir'],{cwd:dir,windowsHide:true,timeout:15000,maxBuffer:1048576});log+=`\n[${analysis} loop injection]\n${stdout}\n${stderr}`;if(/aborted|fatal error|Error:/i.test(stdout+stderr))throw Error('MOS 环路注入分析中止');const rows=(await readFile(path.join(dir,'folded-ac.dat'),'utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.trim().split(/\s+/).map(Number));if(rows.length<100||rows.some(r=>r.length!==3||r.some(x=>!Number.isFinite(x))))throw Error('MOS 环路 AC 数据不完整');return rows;};
      loops={common:await ac('cmac'),differential:await ac('dmac')};
    }
    return {mosSnapshot,params,biasMode,cmfbMode,loops,op,devices,measurementWaveform:fine.rows,waveform:fine.rows.filter((_,i)=>i%16===0||i===fine.rows.length-1),log,netlist,at:new Date().toISOString(),engine:'ngspice · 11 MOS + '+(cmfbMode==='mos'?'5 MOS EA / RC load':'behavioral EA')+(biasMode==='generated'?' + 3 MOS bias generation':''),refinementMv:error*1e3};
  }catch(e){const x=e as {stdout?:string;stderr?:string;message?:string};throw new SpiceSimulationError(x.message??'折叠共源共栅仿真失败',log+(x.stdout??'')+(x.stderr??''));}
  finally{if(path.dirname(dir)===runtime&&path.basename(dir).startsWith('folded-'))await rm(dir,{recursive:true,force:true});}
}
