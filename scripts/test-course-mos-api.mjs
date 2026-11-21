import assert from 'node:assert/strict';
import {defaults} from '../src/models.ts';
const origin=process.argv[2]||'http://127.0.0.1:5194';if(new URL(origin).hostname!=='127.0.0.1')throw Error('Exact localhost required');
const post=(body,headers={})=>fetch(origin+'/api/course-reference',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)}),checks=[];
for(const[kind,count]of[['device',1],['bias',5],['folded-reference',2]]){
 const response=await post({kind,params:defaults[kind==='folded-reference'?'folded':kind]}),data=await response.json();assert.equal(response.status,200,JSON.stringify(data));assert.equal(data.mosSnapshot.mosOperatingPoints.length,count);assert.equal(data.mosSnapshot.point.kind,'op');assert.match(data.log,/stdout/);for(const m of data.mosSnapshot.mosOperatingPoints)assert.ok(Object.values(m.values).every(Number.isFinite));checks.push(kind+' real OP');
}
for(const[body,label]of[
 [{kind:'../../private',params:defaults.device},'unknown template rejected'],
 [{kind:'device',params:{...defaults.device,vgs:9999}},'invalid bias rejected'],
 [{kind:'device',params:{...defaults.device,width:'2\n.include private'}},'text injection rejected'],
]){const r=await post(body);assert.equal(r.status,400);checks.push(label);}
assert.equal((await post({kind:'device',params:defaults.device},{Origin:'https://example.com'})).status,403);checks.push('foreign origin rejected');
assert.equal((await post({padding:'x'.repeat(17000)})).status,413);checks.push('oversize rejected');
console.log(JSON.stringify({origin,passed:checks.length,checks},null,2));
