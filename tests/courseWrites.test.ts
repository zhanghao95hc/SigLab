import test from 'node:test';
import assert from 'node:assert/strict';
import { commitNote,commitRecords,mergeSetting } from '../src/courseWrites.ts';
import { defaults } from '../src/models.ts';
import { recoverCell } from '../src/projectDraft.ts';
import { schematicExample } from '../src/schematic.ts';
import { defaultExperiment } from '../src/workbenchExperiment.ts';

function storage(){
 const values=new Map<string,string>();
 return {get length(){return values.size;},clear:()=>values.clear(),removeItem:(key:string)=>values.delete(key),key:(i:number)=>[...values.keys()][i]??null,getItem:(key:string)=>values.get(key)??null,setItem:(key:string,v:string)=>values.set(key,v)} as Storage;
}
const record=(id:string)=>({id,at:new Date().toISOString(),lesson:'intro' as const,note:'A',params:defaults.intro,modelVersion:1 as const});
test('incremental record writes never resurrect deleted IDs, including identical and divergent imports',()=>{
 const db=storage(),a=record('a'),b=record('b');
 commitRecords(db,{add:[a]});
 assert.deepEqual(commitRecords(db,{add:[b]}).map(r=>r.id),['b','a']);
 commitRecords(db,{remove:'a'});
 assert.deepEqual(commitRecords(db,{add:[record('c')]}).map(r=>r.id),['c','b']);
 assert.equal(commitRecords(db,{add:[b]}).length,2);
 assert.equal(commitRecords(db,{add:[{...b,note:'B'}]}).length,3);
 db.setItem('signal-lab:records','broken');
 assert.throws(()=>commitRecords(db,{add:[a]}));
 assert.equal(db.getItem('signal-lab:records'),'broken');
});
test('different notes and parameters merge, divergent edits preserve both versions for review',()=>{
 const db=storage();
 commitNote(db,'intro','','A');commitNote(db,'sram','','B');
 assert.deepEqual(commitNote(db,'intro','','C'),{conflict:true,remote:'A'});
 assert.deepEqual(JSON.parse(db.getItem('signal-lab:notes')!),{intro:'A',sram:'B'});
 assert.deepEqual(mergeSetting('params',{intro:{a:1,b:2}},{intro:{a:3,b:2}},{intro:{a:1,b:4},mos:{c:3}}),{intro:{a:3,b:4},mos:{c:3}});
 assert.deepEqual(mergeSetting('completed',['intro'],[],['intro','mos']),['mos']);
});
test('per-tab recovery preserves incomplete values and never overlays a changed project',()=>{
 const graph=schematicExample('rc'),active={id:'rc',graph,setup:defaultExperiment(graph)};
 const cell=structuredClone(active);
 cell.graph.devices.find(d=>d.id==='R1')!.values.value='';
 const raw=JSON.stringify({base:'unchanged',cell});
 assert.equal(recoverCell(raw,'unchanged',active).graph.devices.find(d=>d.id==='R1')!.values.value,'');
 assert.throws(()=>recoverCell(raw,'changed',active));
});
