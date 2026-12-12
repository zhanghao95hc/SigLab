import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { projectRoot, verifyBuildManifest } from './build-manifest.mjs';
import { playwrightCliPath } from './ui-test-runtime.mjs';

const suites = {
 'schematic-api':'test-schematic-api.mjs',
 course:'test-ui.mjs', schematic:'test-schematic-ui.mjs', workbench:'test-workbench-environment-ui.mjs',
 editing:'test-workbench-editing-ui.mjs', 'course-mos':'test-course-mos-ui.mjs', monte:'test-monte-carlo-ui.mjs', performance:'test-performance-noise-ui.mjs',
};
const selected = process.argv.find(arg=>arg.startsWith('--suite='))?.slice(8).split(',') || Object.keys(suites);
if(!selected.length||selected.some(name=>!Object.hasOwn(suites,name)))throw Error('Unknown UI suite. Choose '+Object.keys(suites).join(', '));
const external=process.argv.find(arg=>/^https?:\/\//.test(arg));
if(external&&(new URL(external).protocol!=='http:'||new URL(external).hostname!=='127.0.0.1'))throw Error('UI tests require http://127.0.0.1 and a local port.');
const dev=process.argv.includes('--dev'),manifest=dev?null:verifyBuildManifest();playwrightCliPath();
const artifacts=path.resolve(process.env.ARTIFACT_DIR||path.join(projectRoot,'.runtime','ui-check-'+Date.now()));fs.mkdirSync(artifacts,{recursive:true});
let commit='unknown';try{commit=execFileSync('git',['rev-parse','HEAD'],{cwd:projectRoot,encoding:'utf8'}).trim();}catch{}
const report={commit,node:process.version,platform:process.platform,browser:process.env.SIGNAL_LAB_UI_BROWSER||'chromium',suites:[]};
async function unusedPort(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;}
async function ready(origin,child){for(let i=0;i<120;i++){if(child?.exitCode!==null&&child?.exitCode!==undefined)throw Error('Test service exited. See server.log.');try{const r=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(800)});if(r.ok)return await r.json();}catch{}await new Promise(resolve=>setTimeout(resolve,250));}throw Error('Test service did not start. See server.log.');}
async function stop(child){if(!child||child.exitCode!==null)return;if(process.platform==='win32'){try{execFileSync('taskkill',['/pid',String(child.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'});}catch{}}else{try{process.kill(-child.pid,'SIGTERM');}catch{child.kill();}}}
for(const name of selected){
 const folder=path.join(artifacts,name);fs.mkdirSync(folder,{recursive:true});let service;
 const serverLog=fs.createWriteStream(path.join(folder,'server.log'));const log=fs.createWriteStream(path.join(folder,'suite.log'));
 try{
  let origin=external;
  if(!origin){const port=await unusedPort();origin='http://127.0.0.1:'+port;service=spawn(process.execPath,['server/index.ts',...(dev?[]:['--production'])],{cwd:projectRoot,detached:process.platform!=='win32',windowsHide:true,env:{...process.env,PORT:String(port),SIGNAL_LAB_RUNTIME:path.join(folder,'runtime'),SIGNAL_LAB_DATA:path.join(folder,'data')},stdio:['ignore','pipe','pipe']});service.stdout.pipe(serverLog,{end:false});service.stderr.pipe(serverLog,{end:false});}
  const health=await ready(origin,service),started=Date.now();if(manifest&&health.buildId!==manifest.buildId)throw Error('Test service build differs from the current verified source. Expected '+manifest.buildId+', received '+health.buildId);console.log('Running '+name+' · '+origin+' · '+folder);
  const child=spawn(process.execPath,[path.join(projectRoot,'scripts',suites[name]),origin],{cwd:projectRoot,windowsHide:true,env:{...process.env,ARTIFACT_DIR:folder},stdio:['ignore','pipe','pipe']});child.stdout.on('data',chunk=>{process.stdout.write(chunk);log.write(chunk);});child.stderr.on('data',chunk=>{process.stderr.write(chunk);log.write(chunk);});
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});report.suites.push({name,origin,health,exitCode:code,durationMs:Date.now()-started});
  if(code!==0)process.exitCode=1;
 }catch(error){report.suites.push({name,error:error.message});process.exitCode=1;console.error(name+': '+error.message);}
 finally{await stop(service);serverLog.end();log.end();fs.writeFileSync(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));}
}
console.log('UI report: '+path.join(artifacts,'report.json'));
