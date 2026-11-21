import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionStore } from '../src/sessionStore.ts';
import { validateProjectBackup,exportProjectBackup,importProjectBackup } from '../src/projectBackup.ts';
import { biasDefaults } from '../src/biasGenerator.ts';
import { peripheralDefaults } from '../src/sramPeripheral.ts';
import { validateArchive } from '../src/resultArchive.ts';
import { principleGuides } from '../src/principleGuides.ts';
function storage(){const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);},map};}
test('Unmounting panels preserves independent lesson state and an in-flight result can finish after unsubscribe',()=>{
 const s=createSessionStore();let calls=0;
 s.get('folded:config',{...biasDefaults});s.get('sram:config',{...peripheralDefaults});s.get<unknown>('opamp:result',null);
 const unsubscribe=s.subscribe('opamp:result',()=>calls++);unsubscribe();s.set('opamp:result',{at:'complete',log:'actual result'});
 assert.deepEqual(s.get('opamp:result',null),{at:'complete',log:'actual result'});assert.equal(calls,0);
 s.set<typeof biasDefaults>('folded:config',v=>({...v,scale:.75,kind:'vbp'}));assert.equal(s.get('folded:config',biasDefaults).scale,.75);assert.equal(s.get('sram:config',peripheralDefaults).bench,'precharge');
});
test('Project backups round-trip specialist configurations, notes, reading topics and old experiment backups',async()=>{
 const a=storage(),guideKey='signal-lab:guide-step:opamp:'+principleGuides.opamp[0].id;a.setItem('signal-lab:bias-generator-v1',JSON.stringify({...biasDefaults,scale:.75,kind:'vbp'}));a.setItem('signal-lab:sram-peripheral-v1',JSON.stringify({...peripheralDefaults,bench:'sense',diff:20}));a.setItem('signal-lab:notes',JSON.stringify({folded:'自己的解释'}));a.setItem(guideKey,'2');
 a.setItem('signal-lab:reading-open-v1',JSON.stringify({['opamp:guide-index:'+principleGuides.opamp[0].id]:true}));a.setItem('signal-lab:mos-note-draft-v1',JSON.stringify('待核对过驱动与建立时间'));
 const data=await exportProjectBackup(a,false),b=storage();await importProjectBackup(data,b);assert.equal(b.getItem('signal-lab:notes'),a.getItem('signal-lab:notes'));assert.equal(JSON.parse(b.getItem('signal-lab:bias-generator-v1')!).scale,.75);assert.equal(JSON.parse(b.getItem('signal-lab:sram-peripheral-v1')!).diff,20);
 assert.throws(()=>validateProjectBackup({...data,settings:{...data.settings,'unknown-key':{}}}));assert.throws(()=>validateProjectBackup({...data,settings:{'bias-generator-v1':{...biasDefaults,scale:500}}}));
 assert.equal(b.getItem(guideKey),'2');assert.throws(()=>validateProjectBackup({...data,settings:{[guideKey.slice('signal-lab:'.length)]:999}}));
 assert.equal(b.getItem('signal-lab:reading-open-v1'),a.getItem('signal-lab:reading-open-v1'));assert.equal(b.getItem('signal-lab:mos-note-draft-v1'),a.getItem('signal-lab:mos-note-draft-v1'));assert.throws(()=>validateProjectBackup({...data,settings:{'reading-open-v1':{unknown:true}}}));
 assert.throws(()=>validateProjectBackup({...data,settings:{params:{mos:{width:99999}}}}));
});
test('A project quota failure rolls back settings instead of half-importing or deleting valid notes',async()=>{
 const s=storage();s.setItem('signal-lab:notes',JSON.stringify({mos:'原笔记'}));const snapshot=await exportProjectBackup(s,false);snapshot.settings.notes={mos:'新笔记'};snapshot.settings['bias-generator-v1']=biasDefaults;
 let failed=false;const access={...s,setItem:(key:string,v:string)=>{if(key.endsWith('bias-generator-v1')&&!failed){failed=true;throw Error('quota');}s.setItem(key,v);}};
 await assert.rejects(importProjectBackup(snapshot,access),/quota/);assert.equal(s.getItem('signal-lab:notes'),JSON.stringify({mos:'原笔记'}));
});
test('Raw result archives reject foreign endpoints and duplicate identities',()=>{
 const row={id:'run1',endpoint:'/api/folded',at:new Date().toISOString(),payload:{},result:{log:'engine output',netlist:'defined circuit'}};
 assert.equal(validateArchive([row]).length,1);assert.throws(()=>validateArchive([row,row]));assert.throws(()=>validateArchive([{...row,endpoint:'/api/execute'}]));
});
