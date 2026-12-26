import assert from 'node:assert/strict';
import { chromium,firefox,webkit } from 'playwright';

// Point at an already running production service. All data lives in a fresh,
// non-persistent browser context. No simulation or server write is requested.
const url=new URL(process.argv[2]??'http://127.0.0.1:5173');
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password,'Local Signal Lab URL required');
const origin=url.origin;
const browserName=process.env.SIGNAL_LAB_UI_BROWSER||'chromium';
const engines={chromium,chrome:chromium,msedge:chromium,firefox,webkit};
assert.ok(Object.hasOwn(engines,browserName),'Unsupported browser');
const browser=await engines[browserName].launch({
  headless:true,...(['chrome','msedge'].includes(browserName)?{channel:browserName}:{}),
});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.locator('main h1').waitFor();
  const homeScriptBytes=await page.evaluate(()=>performance.getEntriesByType('resource')
    .filter(r=>new URL(r.name).pathname.endsWith('.js')).reduce((sum,r)=>sum+r.decodedBodySize,0));
  const health=await page.request.get(origin+'/api/health');
  assert.ok(health.ok(),'Missing local health endpoint');
  const {buildId}=await health.json();
  await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('signal-lab-results',3);
      r.onupgradeneeded=()=>{
        const db=r.result;
        db.createObjectStore('workbench');
        db.createObjectStore('monte-carlo',{keyPath:'id'}).createIndex('created','at');
        db.createObjectStore('runs',{keyPath:'id'});
      };
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    const tx=db.transaction('runs','readwrite');
    const points=Array.from({length:20000},(_,x)=>[x/100000,Math.sin(x),Math.cos(x)]);
    for(let i=0;i<23;i++)tx.objectStore('runs').put({
      id:'qa-'+i,endpoint:'/api/digital',pinned:i<3,at:new Date(1760000000000+i*1000).toISOString(),
      payload:{},result:{log:'QA',netlist:'QA',waveform:points},
    });
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    db.close();
    window.reads={};
    for(const method of ['get','getAll']){
      const original=IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method]=function(...args){
        const key=this.name+'-'+method;
        window.reads[key]=(window.reads[key]??0)+1;
        return original.apply(this,args);
      };
    }
  });
  const times=[];
  for(let i=0;i<7;i++){
    const t=performance.now();
    await page.getByRole('button',{name:'我的笔记'}).click();
    await page.locator('.project-backup summary').filter({hasText:'23 次'}).waitFor();
    times.push(+(performance.now()-t).toFixed(1));
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({state:'hidden'});
  }
  const warm=times.slice(1).sort((a,b)=>a-b);
  const reads=await page.evaluate(()=>window.reads);
  console.log(JSON.stringify({
    buildId,browser:browserName,browserVersion:browser.version(),homeScriptBytes,archives:23,samplesPerArchive:20000,
    firstOpenMs:times[0],repeatedMs:times.slice(1),medianWarmMs:+((warm[2]+warm[3])/2).toFixed(2),reads,errors,
  },null,2));
  assert.deepEqual(errors,[]);
  assert.equal(reads['runs-getAll']??0,0,'Notebook listing requested every waveform');
  assert.ok(reads['run-directory-getAll']>=7,'Missing directory reads');
}finally{
  await browser.close();
}
