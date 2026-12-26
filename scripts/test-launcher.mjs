import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import path from 'node:path';
import { verifyBuildManifest } from './build-manifest.mjs';
const manifest=verifyBuildManifest(), exe=process.argv[2]&&path.resolve(process.argv[2]), run=promisify(execFile), results=[];
const fixtures=[
 ['same-build',{app:'signal-lab',version:manifest.courseVersion,buildId:manifest.buildId,webBuildId:manifest.buildId,buildMatched:true},0],
 ['stale-web',{app:'signal-lab',buildId:manifest.buildId,webBuildId:'old',buildMatched:false},2],
 ['unverified-web',{app:'signal-lab',buildId:manifest.buildId},2],
 ['old-build',{app:'signal-lab',version:'old',buildId:'old-fixture'},2],
 ['missing-build',{app:'signal-lab',version:'old'},2],
 ['foreign-app',{app:'other'},2],
 ['invalid-health','invalid JSON',2],
];
for(const [name,body,expected] of fixtures){
 let requests=0;const server=http.createServer((req,res)=>{requests++;res.writeHead(200,{'Content-Type':'application/json'});res.end(typeof body==='string'?body:JSON.stringify(body));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const port=server.address().port; let code=0,output='';
  try {const result=await run(exe||process.execPath,[...(exe?[]:['scripts/launch.mjs']),'--no-browser','--port='+port],{windowsHide:true,timeout:15000});output=result.stdout;}
  catch(error){code=error.code;output=error.stderr;}
  assert.equal(code,expected,name+' '+output);assert.ok(requests>0);assert.equal(server.listening,true,'Existing service should keep running');
  results.push({name,code,requests});
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
console.log(JSON.stringify({launcher:exe||'source',buildId:manifest.buildId,passed:results.length,results},null,2));
