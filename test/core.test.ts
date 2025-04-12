import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,evaluate,check} from '../src/store.ts';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';

test('startup, burn and recovery',()=>{
 const db=new Store(':memory:');
 for(let i=1;i<=4;i++)db.record('catalog',{at:i*1000,ok:0,ms:1});
 assert.equal(db.incidents().length,0);
 for(let i=5;i<=8;i++)db.record('catalog',{at:i*1000,ok:0,ms:1});
 assert.equal(db.incidents().length,1);
 assert.equal(db.state('catalog',8000).fast,100);
 for(let i=9;i<=72;i++)db.record('catalog',{at:i*1000,ok:1,ms:1});
 assert.ok(db.incidents()[0].ended);
 assert.equal(db.state('catalog',72000).firing,false);
 assert.equal(db.state('catalog',72000).slow!>6,true);
 db.db.close();
});
test('boundaries',()=>{
 const s=evaluate([{at:1,ok:0,ms:1}],300001);
 assert.equal(s.fast,null);assert.equal(s.count,0);
 const db=new Store(':memory:');
 db.record('catalog',{at:1,ok:1,ms:2});
 assert.throws(()=>db.record('catalog',{at:1,ok:0,ms:1}));
 assert.throws(()=>db.record('catalog',{at:2,ok:7,ms:1}));
 assert.equal(db.state('catalog',3).count,1);
 db.db.close();
});
test('lock and restart',()=>{
 const path='.runtime/'+randomUUID()+'.sqlite';
 const a=new Store(path),b=new Store(path);
 a.db.exec('BEGIN IMMEDIATE');
 assert.throws(()=>b.record('checkout',{at:1,ok:0,ms:2}),/locked/);
 a.db.exec('ROLLBACK');a.db.close();
 b.record('checkout',{at:1,ok:1,ms:2});b.db.close();
 const c=new Store(path);assert.equal(c.state('checkout',2).count,1);c.db.close();
});
test('HTTP success, timeout and failure',async()=>{
 const s=createServer((req,res)=>{
  if(req.url==='/slow')return;
  if(req.url==='/bad')res.statusCode=503;
  res.end('ok');
 });
 s.listen(0,'127.0.0.1');await once(s,'listening');
 try{
  const a=s.address();if(!a||typeof a==='string')throw Error();
  const url='http://127.0.0.1:'+a.port;
  assert.equal((await check(url)).ok,1);
  assert.equal((await check(url+'/bad')).ok,0);
  assert.equal((await check(url+'/slow',40)).ok,0);
 }finally{s.close();s.closeAllConnections()}
});
test('populated state retrieval',{skip:process.env.SUITE!=='full'},()=>{
 const db=new Store(':memory:');
 db.db.exec("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<43200) INSERT INTO checks SELECT 'catalog',i*2000,i%100!=0,2 FROM n");
 let raw:number[]=[];
 for(let i=0;i<520;i++){
   const start=performance.now(),state=db.state('catalog',86400000);
   const ms=performance.now()-start;
   assert.equal(state.count,150);if(i>=20)raw.push(ms);
 }
 writeFileSync('.runtime/bench.json',JSON.stringify(raw));db.db.close();
});
