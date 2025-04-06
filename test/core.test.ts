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


