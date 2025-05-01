import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.ts';
import {metrics,permitted,WriteHealth} from '../src/app.ts';
import {monitors} from '../src/monitors.ts';

test('local origin and authority checks',()=>{
 const host='127.0.0.1:31111';
 assert.ok(permitted(host,host,undefined,undefined));
 assert.ok(permitted(host,host,'http://'+host,'same-origin'));
 assert.ok(!permitted(host,'localhost',undefined,undefined));
 assert.ok(!permitted(host,host,'http://127.0.0.1:31112','same-site'));
 assert.ok(!permitted(host,host,undefined,'cross-site'));
 assert.ok(!permitted(host,host,'null',undefined));
});

test('independent write status and stale series',()=>{
 const health=new WriteHealth();
 health.record('catalog',false);
 health.record('checkout',true);
 assert.ok(!health.ok('catalog'));
 assert.match(health.summary(),/catalog/);
 const store=new Store(':memory:');
 try{
  store.record('catalog',{ok:1,at:1000,ms:9});
  const read=(at:number)=>metrics([{...store.state('catalog',at),storageOk:health.ok('catalog')}]);
  assert.doesNotMatch(read(2000),/pulse_up\{/);
  health.record('catalog',true);
  assert.equal(health.summary(),'OK');
  assert.match(read(2000),/pulse_up\{service="catalog"\} 1/);
  assert.match(read(2000),/pulse_p95_ms\{service="catalog"\} 9/);
  assert.doesNotMatch(read(12000),/pulse_up\{/);
  assert.match(read(12000),/pulse_stale\{service="catalog"\} 1/);
 }finally{store.db.close()}
});

test('reject invalid scrape target before creating files',async()=>{
 await assert.rejects(monitors('.runtime/not-used','localhost:8000'),/Invalid local target/);
 await assert.rejects(monitors('.runtime/not-used','127.0.0.1:65536'),/Invalid local target/);
});

