import { readCourseMos } from './courseMos.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateParams } from '../src/models.ts';
import { makeDigitalNetlist } from '../src/digitalNetlist.ts';
import { measureDigital } from '../src/digital.ts';
import type { DigitalResult,DigitalRow } from '../src/digital.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run=promisify(execFile),runtime=spiceRuntime;
export async function simulateDigital(input:unknown,executable?:string|null):Promise<DigitalResult> {
  const params=validateParams('digital',input),engine=executable??await findSpice();
  if(!engine) throw new Error('未找到 ngspice，请检查本地引擎连接。');
  await mkdir(runtime,{recursive:true});const dir=await mkdtemp(path.join(runtime,'digital-'));let log='';
  try {
    const parse=async(file:string,columns:number,minimum:number)=>{
      const rows=(await readFile(path.join(dir,file),'utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.trim().split(/\s+/).map(Number));
      if(rows.length<minimum||rows.some((r,i)=>r.length!==columns||r.some(x=>!Number.isFinite(x))||(i>0&&r[0]<=rows[i-1][0])))throw new Error('数字门输出向量不完整：'+file);
      return rows;
    };
    const solve=async(step:number)=>{
      const netlist=makeDigitalNetlist(params,step);await writeFile(path.join(dir,'digital.cir'),netlist);
      const {stdout,stderr}=await run(engine,['-b','digital.cir'],{cwd:dir,timeout:15000,windowsHide:true,maxBuffer:1024*1024});
      log+=`[${step} ps stdout]\n${stdout.trimEnd()}\n[stderr]\n${stderr.trimEnd()||'(无输出)'}\n`;
      if(/simulation\(s\) aborted|timestep too small|fatal error|Error on line|Error:/i.test(stdout+stderr))throw new Error('数字门 SPICE 提前中止');
      const raw=await parse('digital-tran.dat',5,100);
      if(raw.at(-1)![0]<9.999e-9)throw new Error('瞬态未完成 10 ns');
      const vtc=await parse('digital-dc.dat',2,300);
      if(Math.abs(vtc[0][0])>1e-9||Math.abs(vtc.at(-1)![0]-params.vdd)>1e-6)throw new Error('DC 扫描未完成');
      return {netlist,rows:raw.map(r=>[r[0]*1e9,...r.slice(1)] as DigitalRow),vtc};
    };
    const coarse=await solve(2),fine=await solve(1);let j=0,refinementMv=0;
    for(const row of fine.rows){while(j<coarse.rows.length-2&&coarse.rows[j+1][0]<row[0])j++;
      const a=coarse.rows[j],b=coarse.rows[j+1],f=(row[0]-a[0])/(b[0]-a[0]);
      if(f>=0&&f<=1)refinementMv=Math.max(refinementMv,Math.abs(row[3]-a[3]-f*(b[3]-a[3]))*1000);
    }
    log+='\n[测量] 完整 1 ps 向量；传播延迟按输入/输出 50% 交越，边沿按输出 10%/90%。0～10 ns 带符号 VDD 电源积分；不含输入理想源供能与初始化储能。仅 Y 电压做 2/1 ps 差值核对。';
    const stride=Math.ceil(fine.rows.length/2000);
    return {mosSnapshot:await readCourseMos(dir,fine.netlist),params,measurementWaveform:fine.rows,waveform:fine.rows.filter((_,i)=>i%stride===0||i===fine.rows.length-1),vtc:fine.vtc,measurement:measureDigital(fine.rows,params),refinementMv,log,netlist:fine.netlist,engine:'ngspice · LEVEL 1',at:new Date().toISOString()};
  }catch(err){
    if(err&&typeof err==='object'&&'stdout' in err)log+='\n[失败 stdout]\n'+String(err.stdout??'')+'\n[失败 stderr]\n'+String('stderr' in err?err.stderr??'':'');
    throw new SpiceSimulationError(err instanceof Error?err.message:'数字门仿真失败',log);
  }finally{if(path.dirname(dir)===runtime&&path.basename(dir).startsWith('digital-'))await rm(dir,{recursive:true,force:true});}
}
