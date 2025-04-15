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







