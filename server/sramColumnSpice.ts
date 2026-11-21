import { readCourseMos } from './courseMos.ts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
import {makeColumnNetlist,validateColumn,measureColumn,columnAt} from '../src/sramColumn.ts';
import type {ColumnResult} from '../src/sramColumn.ts';
const run=promisify(execFile),root=spiceRuntime;
export async function simulateColumn(raw:unknown,executable?:string|null):Promise<ColumnResult>{
 const config=validateColumn(raw),engine=executable??await findSpice();if(!engine)throw Error('未找到 ngspice');await mkdir(root,{recursive:true});const dir=await mkdtemp(path.join(root,'sram-column-'));let log='';
 try{
  const solve=async(step:number)=>{const netlist=makeColumnNetlist(config,step);await writeFile(path.join(dir,'column.cir'),netlist);const {stdout,stderr}=await run(engine,['-b','column.cir'],{cwd:dir,timeout:15000,windowsHide:true,maxBuffer:1048576});log+=`[${step} ps stdout]\n${stdout}\n[stderr]\n${stderr}`;if(/simulation\(s\) aborted|timestep too small|fatal error|Error:/i.test(stdout+stderr))throw Error('SRAM 联合列仿真中止');const rows=(await readFile(path.join(dir,'column.dat'),'utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.trim().split(/\s+/).map(Number)).map(r=>[r[0]*1e9,...r.slice(1)]);if(rows.length<100||rows.some(r=>r.length!==11||r.some(x=>!Number.isFinite(x)))||rows.at(-1)![0]<9.999)throw Error('SRAM 列波形不完整');return{rows,netlist};};
  const coarse=await solve(2),fine=await solve(1);let refinementMv=0;for(const row of fine.rows){const other=columnAt(coarse.rows,row[0]);for(let k=1;k<=6;k++)refinementMv=Math.max(refinementMv,Math.abs(row[k]-other[k])*1000);}
  const stride=Math.ceil(fine.rows.length/2400);return{mosSnapshot:await readCourseMos(dir,fine.netlist),config,...measureColumn(fine.rows,config),waveform:fine.rows.filter((_,i)=>i%stride===0||i===fine.rows.length-1),netlist:fine.netlist,log,at:new Date().toISOString(),engine:'ngspice · MOS connected SRAM column',refinementMv};
 }catch(e){const x=e as {stdout?:unknown;stderr?:unknown;message?:string};throw new SpiceSimulationError(x.message??'SRAM 列仿真失败',log+'\n'+(x.stdout??'')+'\n'+(x.stderr??''));}finally{if(path.dirname(dir)===root&&path.basename(dir).startsWith('sram-column-'))await rm(dir,{recursive:true,force:true});}
}
