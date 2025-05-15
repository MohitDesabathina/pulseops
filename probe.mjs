import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {resolve} from 'node:path';
const id=randomUUID().replaceAll('-',''),dir='.runtime/'+id;
const win=process.platform==='win32';
const app=spawn(win?process.env.ComSpec:'sh',win?['/d','/c','run.bat']:['run.sh'],{stdio:'inherit',windowsHide:true,env:{...process.env,PULSE_PROBE:id}});
const done=once(app,'exit');
async function wait(fn,label,seconds=60){
 for(let n=0;n<seconds*2;n++){
  if(app.exitCode!==null)throw Error('Launcher failed');
  try{const value=await fn();if(value){console.log('Verified '+label);return value}}catch{}
  await delay(500);
 }
 throw Error(label+' timed out');
}
const json=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error();return r.json()};
try{
 await wait(()=>existsSync(dir+'/ready'),'startup');
 const url=readFileSync(dir+'/ready','utf8'),cfg=await json(url+'/api');
 await wait(async()=> (await json(cfg.grafana+'/api/health')).database==='ok','Grafana startup',180);
 await wait(async()=> (await json(cfg.grafana+'/api/dashboards/uid/pulseops')).dashboard.title==='PulseOps','Grafana dashboard',45);
 const fault=mode=>fetch(url+'/fault/catalog/'+mode,{method:'POST',headers:{'X-Pulse':'local'}});
 assert.equal((await fault('bad')).status,400);
 assert.equal((await fault('failure')).status,200);
 await wait(async()=> (await json(url+'/api')).incidents.length>0,'incident');
 await wait(async()=> (await json(cfg.prom+'/api/v1/query?query=pulse_up')).data.result.length===2,'Prometheus samples');

 if(win){
  mkdirSync('target',{recursive:true});
  for(const theme of ['light','dark']){
   const edge=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless','--no-first-run','--disable-background-networking','--disable-gpu','--user-data-dir='+resolve(dir,theme),'--window-size=1360,950','--virtual-time-budget=2200','--screenshot='+resolve('target',theme+'.png'),url+'/#'+theme],
    {windowsHide:true,stdio:'ignore'});
   assert.equal((await once(edge,'exit'))[0],0);
   assert.ok(existsSync('target/'+theme+'.png'));
  }
 }
 await fault('normal');
 await wait(async()=> (await json(url+'/api')).states[0].latest.ok===1,'service recovery');
}finally{
 if(existsSync(dir))writeFileSync(dir+'/stop','');
 assert.equal((await done)[0],0);
}
const again=spawn(win?process.env.ComSpec:'sh',win?['/d','/c','run.bat']:['run.sh'],{stdio:'inherit',windowsHide:true,env:{...process.env,PULSE_PROBE:id,PULSE_ROUND:'again'}});
const ended=once(again,'exit');
try{
 for(let n=0;n<150&&!existsSync(dir+'/ready2');n++)await delay(200);
 const address=readFileSync(dir+'/ready2','utf8');
 const snap=await json(address+'/api');
 assert.ok(snap.incidents.some(x=>x.service==='catalog'));
 console.log('Verified incident after launcher restart');
}finally{
 writeFileSync(dir+'/stop2','');
 assert.equal((await ended)[0],0);
}
