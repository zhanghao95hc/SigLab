import http from 'node:http';import{execFile}from'node:child_process';import{promisify}from'node:util';import assert from'node:assert/strict';import path from'node:path';import{buildId}from'../src/buildInfo.ts';
const exe=path.resolve(process.argv[2]||'release/SignalLab.exe'),run=promisify(execFile),results=[];
for(const [name,body,expected]of[['same-build',{app:'signal-lab',version:'0.3.0',buildId},0],['old-build',{app:'signal-lab',version:'0.2.0',buildId:'old-fixture'},2],['missing-build',{app:'signal-lab',version:'0.2.0'},2]]){
 let requests=0;const server=http.createServer((req,res)=>{requests++;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(body,null,2));});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{let code=0;try{await run(exe,['--no-browser','--port='+server.address().port],{windowsHide:true,timeout:8000});}catch(e){code=e.code;}assert.equal(code,expected,name);assert.ok(requests>0);results.push({name,code,requests});}finally{await new Promise(r=>server.close(r));}
}
console.log(JSON.stringify({exe,buildId,passed:results.length,results},null,2));
