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





