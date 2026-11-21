import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir,mkdtemp,writeFile,rm } from 'node:fs/promises';
import path from 'node:path';
import { makeCourseReference,validateCourseReferenceKind } from '../src/courseReference.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
import { readCourseMos } from './courseMos.ts';
const run=promisify(execFile),root=spiceRuntime;
export async function simulateCourseReference(kindInput:unknown,params:unknown,executable?:string|null){
 const kind=validateCourseReferenceKind(kindInput),netlist=makeCourseReference(kind,params),engine=executable??await findSpice();if(!engine)throw Error('未找到 ngspice');
 await mkdir(root,{recursive:true});const dir=await mkdtemp(path.join(root,'course-reference-'));let log='';
 try{await writeFile(path.join(dir,'reference.cir'),netlist);const{stdout,stderr}=await run(engine,['-b','reference.cir'],{cwd:dir,windowsHide:true,timeout:15000,maxBuffer:1048576});log=`[stdout]\n${stdout}\n[stderr]\n${stderr||'(无输出)'}`;if(/aborted|fatal error|singular matrix|Error:/i.test(log))throw Error('课程参考电路求解失败，请检查偏置');return{kind,mosSnapshot:await readCourseMos(dir,netlist),netlist,log,at:new Date().toISOString(),engine:'ngspice · LEVEL 1 course reference'};
 }catch(e){const x=e as{message?:string;stdout?:string;stderr?:string};throw new SpiceSimulationError(x.message||'参考电路仿真失败',log+(x.stdout||'')+(x.stderr||''));}
 finally{if(path.dirname(dir)===root&&path.basename(dir).startsWith('course-reference-'))await rm(dir,{recursive:true,force:true});}
}
