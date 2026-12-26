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
class ServiceNotListening extends Error {}
async function ready(origin,child){
 // Allow a cold Windows launch time to read and verify the production build.
 // Keep a single wall-clock deadline even when health requests time out.
 const timeoutMs=child?60000:30000;
 const deadline=performance.now()+timeoutMs;
 let last='No health response',spawnError,refusedOnly=true;
 child?.once('error',error=>{spawnError=error;});
 while(performance.now()<deadline){
  if(spawnError)throw spawnError;
  if(child&&(child.exitCode!==null||child.signalCode!==null)){
   throw Error('Test service exited ('+(child.signalCode??child.exitCode)+') at '+origin+'. See server.log.');
  }
  try{
   const remaining=Math.max(1,Math.ceil(deadline-performance.now()));
   const r=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(Math.min(1500,remaining))});
   refusedOnly=false;
   if(r.ok)return await r.json();
   last='HTTP '+r.status;
   await r.body?.cancel();
  }catch(error){
   last=error.cause?.code??error.message;
   if(last!=='ECONNREFUSED')refusedOnly=false;
  }
  await new Promise(resolve=>setTimeout(resolve,Math.min(250,Math.max(0,deadline-performance.now()))));
 }
 const Failure=refusedOnly&&last==='ECONNREFUSED'&&child?.exitCode===null&&child.signalCode===null?ServiceNotListening:Error;
 throw new Failure('Test service at '+origin+' did not become ready within '+timeoutMs+' ms. Last health check: '+last+'. See server.log.');
}
async function stop(child){if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;if(process.platform==='win32'){try{execFileSync('taskkill',['/pid',String(child.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'});}catch{}}else{try{process.kill(-child.pid,'SIGTERM');}catch{child.kill();}}}
for(const name of selected){
 const folder=path.join(artifacts,name);
 fs.mkdirSync(folder,{recursive:true});
 const serverLog=fs.createWriteStream(path.join(folder,'server.log'));
 const log=fs.createWriteStream(path.join(folder,'suite.log'));
 const launchTime=Date.now(),launches=[];
 let service,origin=external,health;
 try{
  for(let attempt=1;;attempt++){
   const start=Date.now();
   if(!external){
    const port=await unusedPort();
    origin='http://127.0.0.1:'+port;
    service=spawn(process.execPath,['server/index.ts',...(dev?[]:['--production'])],{
     cwd:projectRoot,detached:process.platform!=='win32',windowsHide:true,stdio:['ignore','pipe','pipe'],
     env:{...process.env,PORT:String(port),SIGNAL_LAB_RUNTIME:path.join(folder,'runtime'),SIGNAL_LAB_DATA:path.join(folder,'data')},
    });
    service.stdout.pipe(serverLog,{end:false});
    service.stderr.pipe(serverLog,{end:false});
    serverLog.write(new Date().toISOString()+' Starting '+origin+' (PID '+service.pid+')\n');
   }
   try{
    health=await ready(origin,service);
    launches.push({origin,elapsedMs:Date.now()-start});
    break;
   }catch(error){
    launches.push({origin,elapsedMs:Date.now()-start,error:error.message});
    serverLog.write(error.message+'\n');
    // Retry only our own cold process that never listened. Never rerun a
    // scenario, touch an external service or disregard an HTTP response.
    if(external||attempt!==1||!(error instanceof ServiceNotListening))throw error;
    await stop(service);
    if(service.exitCode===null&&service.signalCode===null){
     await new Promise(resolve=>{
      const timer=setTimeout(resolve,2000);
      service.once('exit',()=>{clearTimeout(timer);resolve();});
     });
    }
    if(service.exitCode===null&&service.signalCode===null)throw error;
    console.warn(name+': '+error.message+' Starting a fresh test service once.');
   }
  }
  const started=Date.now();
  if(manifest&&health.buildId!==manifest.buildId)throw Error('Test service build differs from the current verified source. Expected '+manifest.buildId+', received '+health.buildId);
  console.log('Running '+name+' · '+origin+' · '+folder);
  const child=spawn(process.execPath,[path.join(projectRoot,'scripts',suites[name]),origin],{
   cwd:projectRoot,windowsHide:true,env:{...process.env,ARTIFACT_DIR:folder},stdio:['ignore','pipe','pipe'],
  });
  child.stdout.on('data',chunk=>{process.stdout.write(chunk);log.write(chunk);});
  child.stderr.on('data',chunk=>{process.stderr.write(chunk);log.write(chunk);});
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  report.suites.push({name,origin,health,launches,startupMs:started-launchTime,exitCode:code,durationMs:Date.now()-started});
  if(code!==0)process.exitCode=1;
 }catch(error){
  report.suites.push({name,launches,elapsedMs:Date.now()-launchTime,error:error.message});
  process.exitCode=1;
  console.error(name+': '+error.message);
 }finally{
  await stop(service);
  serverLog.end();
  log.end();
  fs.writeFileSync(path.join(artifacts,'report.json'),JSON.stringify(report,null,2));
 }
}
console.log('UI report: '+path.join(artifacts,'report.json'));
