import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { streamSchematicBatch } from '../server/schematicBatch.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';

test('one connection streams results out of order with stable indices and per-task errors', async () => {
 const queue = new SimulationQueue(2);
 let release!: () => void;
 const gate = new Promise<void>(resolve=>{release=resolve;});
 const server = createServer((_,response)=>{
  void streamSchematicBatch([0,1,2],response,queue,async graph=>{
   if (graph===0) await gate;
   if (graph===2) throw Error('engine diagnostic');
   return {graph};
  },error=>({error:(error as Error).message}));
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  assert.match(res.headers.get('content-type')!,/ndjson/);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  const record = async () => {
   while (!buffered.includes('\n')) {
    const {value,done} = await reader.read();
    assert.equal(done,false);
    buffered += value;
   }
   const newline = buffered.indexOf('\n'), value = JSON.parse(buffered.slice(0,newline));
   buffered = buffered.slice(newline+1);
   return value;
  };
  assert.deepEqual(await record(),{index:1,result:{graph:1}});
  assert.deepEqual(await record(),{index:2,error:'engine diagnostic'});
  release();
  assert.deepEqual(await record(),{index:0,result:{graph:0}});
  assert.equal((await reader.read()).done,true);
 } finally {
  release();
  server.closeAllConnections();
  await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
 }
});
