import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Store,evaluate,check} from '../src/store.ts';

test('exact thresholds, half-open windows, allowance and nearest rank',()=>{
 const now=400_000;
 const samples=Array.from({length:150},(_,i)=>({
  at:i<100?now-160_000+i*1000:now-(149-i)*1000,ms:i+1,ok:i<2||(i>=100&&i<107)?0:1
 }));
 const state=evaluate([...samples,{at:now-300_000,ok:0,ms:1e6},{at:now+1,ok:0,ms:1e6}],now);
 assert.equal(state.count,150);
 assert.equal(state.shortCount,50);
 assert.equal(state.errors,9);
 assert.equal(state.shortErrors,7);
 assert.equal(state.fast,14);
 assert.equal(state.slow,6);
 assert.equal(state.firing,true);
 assert.equal(state.p50,75);
 assert.equal(state.p95,143);
 assert.equal(state.p99,149);
 assert.equal(state.allowedErrors,1);
 assert.equal(state.remainingErrors,-8);
 samples[1].ok=1;
 assert.equal(evaluate(samples,now).firing,false);
});

test('stale data never resolves an incident and gaps remain unfilled',()=>{
 const store=new Store(':memory:');
 try{
  for(let i=1;i<=5;i++)store.record('catalog',{at:i*1000,ok:0,ms:3});
  const active=store.state('catalog',15_000);
  assert.equal(active.firing,true);
  assert.equal(active.stale,false);
  assert.equal(store.state('catalog',15_001).stale,true);
  assert.equal(store.state('catalog',15_001).firing,false);
  const stale=store.state('catalog',305_000);
  assert.equal(stale.count,0);
  assert.equal(stale.ageMs,300_000);
  assert.equal(stale.p95,null);
  assert.equal(stale.activeIncident,active.activeIncident);
  assert.equal(store.incidents()[0].ended,null);
  for(let i=0;i<5;i++)store.record('catalog',{at:306_000+i*2000,ok:1,ms:1});
  const row=store.incidents()[0];
  assert.equal(row.start_fast,100);
  assert.equal(row.start_errors,5);
  assert.equal(row.end_fast,0);
  assert.equal(row.ended,314_000);
  store.record('catalog',{at:320_000,ok:1,ms:1});
  const after=store.state('catalog',320_000);
  assert.equal(after.count,6);
  assert.equal(after.gapCount,1);
  assert.equal(after.maxGapMs,6000);
 }finally{store.db.close()}
});





