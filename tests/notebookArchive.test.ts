import test from 'node:test';
import assert from 'node:assert/strict';
import {commitNote,commitRecords,RecordCapacityError,RecordConflict} from '../src/courseWrites.ts';
import {readArchiveDirectory,readArchiveEntry,readResultArchive,replaceResultArchive,putSimulationArchive,setSimulationArchivePinned} from '../src/resultArchive.ts';
import {courseArchiveRelevant} from '../src/courseSignals.ts';
import {defaults} from '../src/models.ts';
import {describeParameter} from '../src/courseControls.ts';
import {validateProjectBackup,exportProjectBackup,importProjectBackup} from '../src/projectBackup.ts';
import {freshTracks,trackTemplatesKey} from '../src/waveTracks.ts';

function storage(){
 const values=new Map<string,string>();
 return {get length(){return values.size;},clear:()=>values.clear(),removeItem:(key:string)=>values.delete(key),
  key:(i:number)=>[...values.keys()][i]??null,getItem:(key:string)=>values.get(key)??null,setItem:(key:string,v:string)=>values.set(key,v)} as Storage;
}
const record=(id:string)=>({id,lesson:'intro' as const,params:defaults.intro,at:'2026-01-01T00:00:00Z',modelVersion:1 as const,note:'A'});

test('a full notebook rejects a whole overflowing import without evicting records or blocking deduplication',()=>{
 const db=storage(),rows=Array.from({length:100},(_,i)=>record('test-'+i));
 const full=commitRecords(db,{add:rows}),saved=db.getItem('signal-lab:records');
 assert.throws(()=>commitRecords(db,{add:[rows[0],record('extra')]}),RecordCapacityError);
 assert.throws(()=>commitRecords(db,{add:[{...rows[0],note:'B'}]}),RecordCapacityError);
 assert.equal(db.getItem('signal-lab:records'),saved);
 assert.deepEqual(commitRecords(db,{add:[rows[0]]}),full);
 commitRecords(db,{remove:rows[99].id,expected:full[99]});
 assert.equal(commitRecords(db,{add:[record('extra')]}).length,100);
});

test('a stale delete cannot remove a different version and an oversized note cannot poison other lessons',()=>{
 const db=storage(),[saved]=commitRecords(db,{add:[record('one')]});
 assert.throws(()=>commitRecords(db,{remove:saved.id,expected:{...saved,note:'B'}}),RecordConflict);
 assert.deepEqual(JSON.parse(db.getItem('signal-lab:records')!),[saved]);
 assert.throws(()=>commitNote(db,'intro','','x'.repeat(20001)),/20,000/);
 assert.equal(db.getItem('signal-lab:notes'),null);
 assert.equal(commitNote(db,'sram','','ok').conflict,false);
});

test('record fields use the actual control units and retain unknown values',()=>{
 assert.equal(describeParameter('intro','r',10).display,'10 kΩ');
 assert.equal(describeParameter('intro','c',100).display,'100 pF');
 assert.equal(describeParameter('opamp','mode',1).display,'Ahuja');
 assert.equal(describeParameter('opamp','extra',0).display,'0');
});

test('project settings include track templates, preserve older libraries and reject invalid templates before writes',async()=>{
 const a=storage(),b=storage(),key='signal-lab:'+trackTemplatesKey;
 const item={name:'RC',analysis:'ac',range:[1,1e6],layout:freshTracks()};
 a.setItem(key,JSON.stringify([item]));
 const saved=await exportProjectBackup(a,false);
 assert.deepEqual(saved.settings[trackTemplatesKey],[item]);
 await importProjectBackup(saved,b);
 await importProjectBackup({...saved,settings:{}},b);
 assert.equal(b.getItem(key),a.getItem(key));
 for(const templates of [[item,item],[{...item,range:[0,1]}],[{...item,layout:{...freshTracks(),axes:{a:[2,1]}}}]]){
  assert.throws(()=>validateProjectBackup({...saved,settings:{[trackTemplatesKey]:templates}}),/布局/);
 }
 await importProjectBackup({...saved,settings:{[trackTemplatesKey]:[]}},b);
 assert.equal(b.getItem(key),'[]');
});

const raw=(id:string,i:number,endpoint='/api/spice')=>({id,at:new Date(i*1000).toISOString(),endpoint,payload:{id:'intro'},result:{log:'ok',netlist:'ok',waveform:[[1,2]]}});
test('an archive rejects invalid dates and empty IDs before replacing data and sorts offset timestamps by instant',async()=>{
 const a={...raw('a',1),at:'2026-12-26T10:30:00+08:00'},b={...raw('b',1),at:'2026-12-26T03:00:00Z'};
 await replaceResultArchive([a,b]);
 await assert.rejects(replaceResultArchive([{...a,id:''}]),/格式/);
 await assert.rejects(replaceResultArchive([{...a,at:2026 as unknown as string}]),/格式/);
 assert.deepEqual((await readArchiveDirectory()).map(row=>row.id),['b','a']);
});

test('archive directory carries no waveform data and selecting a lesson or an ID retrieves the corresponding complete rows',async()=>{
 const rows=[raw('one',1),raw('two',2,'/api/digital'),raw('three',3,'/api/schematic-noise'),raw('four',4)];
 await replaceResultArchive(rows);
 const directory=await readArchiveDirectory();
 assert.equal(directory.length,4);
 assert.deepEqual(directory[0],{id:'four',at:rows[3].at,endpoint:'/api/spice',lesson:'intro'});
 assert.deepEqual(await readResultArchive(row=>courseArchiveRelevant('intro',row)),[rows[3],rows[0]]);
 assert.deepEqual(await readResultArchive(row=>courseArchiveRelevant('intro',row),1),[rows[3]]);
 assert.deepEqual(await readResultArchive(row=>courseArchiveRelevant('folded',row)),[rows[2]]);
 assert.deepEqual(await readArchiveEntry('two'),rows[1]);
 await replaceResultArchive([]);
 assert.equal(await readArchiveEntry('two'),undefined);
 await assert.rejects(setSimulationArchivePinned('two',true),/移出/);
 assert.deepEqual(await readArchiveDirectory(),[]);
 await putSimulationArchive(raw('two',20));
 await assert.rejects(setSimulationArchivePinned('two',true,rows[1]),/替换/);
 assert.equal((await readArchiveEntry('two'))?.at,raw('two',20).at);
 assert.ok(!(await readArchiveEntry('two'))?.pinned);
});

test('pin limits and retention do not drop an existing baseline or misreport a rejected pin',async()=>{
 const rows=Array.from({length:11},(_,i)=>({...raw('run'+i,i),pinned:i<10}));
 await replaceResultArchive(rows);
 await assert.rejects(setSimulationArchivePinned('run10',true),/最多固定/);
 await putSimulationArchive(raw('run1',100));
 assert.equal((await readArchiveEntry('run1'))?.pinned,true);
 assert.equal((await readArchiveDirectory()).filter(row=>row.pinned).length,10);
 await replaceResultArchive([]);
});
