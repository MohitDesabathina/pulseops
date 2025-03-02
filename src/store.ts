import {DatabaseSync} from 'node:sqlite';
import type {StatementSync} from 'node:sqlite';

export const services=['catalog','checkout'] as const;
export type Name=typeof services[number];
export type Sample={at:number,ok:number,ms:number};
const SHORT=60_000, LONG=300_000, STALE=10_000, GAP=5_000;

function validTime(at:number):void {
 if(!Number.isSafeInteger(at)||at<0)throw Error('Invalid timestamp');
}

function validate(check:Sample):void {
 validTime(check.at);
 if(!Number.isFinite(check.ms)||check.ms<0||(check.ok!==0&&check.ok!==1))throw Error('Invalid check');
}

function burn(count:number,errors:number,shortCount:number,shortErrors:number,stale:boolean){
 const ready=!stale&&shortCount>=3&&count>=5;
 // Integer comparisons keep decisions stable exactly on the 14x / 6x boundary.
 const firing=ready&&100*shortErrors>=14*shortCount&&100*errors>=6*count;
 const allowedErrors=Math.floor(count/100);
 return {ready,firing,count,errors,shortCount,shortErrors,allowedErrors,remainingErrors:allowedErrors-errors,
    availability:count?1-errors/count:null,fast:shortCount?100*shortErrors/shortCount:null,
    slow:count?100*errors/count:null};
}

export function evaluate(samples:Sample[],now:number){
 validTime(now);
 const data:Sample[]=[];
 let last:number|null=null;
 for(const sample of samples){
  validate(sample);
  if(sample.at>now)continue;
  if(last===null||sample.at>last)last=sample.at;
  if(sample.at>now-LONG)data.push(sample);
 }
 data.sort((a,b)=>a.at-b.at);
 let errors=0,shortCount=0,shortErrors=0,gapCount=0,maxGapMs=0;
 const latency:number[]=[];
 for(const [i,sample] of data.entries()){
  if(!sample.ok)errors++;
  if(sample.at>now-SHORT){shortCount++;if(!sample.ok)shortErrors++}
  if(i){
   const elapsed=sample.at-data[i-1].at;
   if(elapsed===0)throw Error('Duplicate timestamp');
   if(elapsed>GAP)gapCount++;
   maxGapMs=Math.max(maxGapMs,elapsed);
  }
  latency.push(sample.ms);
 }
 latency.sort((a,b)=>a-b);
 const rank=(p:number)=>latency.length?latency[Math.ceil(p*latency.length/100)-1]:null;
 const ageMs=last===null?null:now-last;
 const stale=ageMs===null||ageMs>STALE;
 return {...burn(data.length,errors,shortCount,shortErrors,stale),stale,ageMs,
   p50:rank(50),p95:rank(95),p99:rank(99),gapCount,maxGapMs};
}

function guidance(metrics:ReturnType<typeof evaluate>,latest:Sample|null,active:number|null):string{
 if(metrics.stale)return active!==null
  ?'Incident still open. Restore check collection before inferring recovery.'
  :'No fresh sample. Check the local listener and storage before interpreting burn.';
 if(!metrics.ready)return 'Collect at least three recent checks and five total before evaluating burn.';
 if(!latest?.ok)return 'Check the injected fault and service response. Restore normal mode and watch for fresh successes.';
 if(metrics.firing)return 'The latest check passed. Earlier failures still exceed both burn thresholds.';
 if(metrics.gapCount)return 'Sampling gaps detected. Missing time is excluded from observed availability.';
 if(metrics.remainingErrors<0)return 'Failure allowance exceeded. Track the five-minute window as failures expire.';
 return 'Burn alert clear. Continue monitoring fresh samples.';
}

type WindowData={
 from:number; until:number; version:string; data:Sample[]; active:number|null;
 latestAt:number|null; metrics:ReturnType<typeof evaluate>;
};

export class Store {
 db:DatabaseSync;
 private statements=new Map<string,StatementSync>();
 private windows=new Map<Name,WindowData>();

 constructor(file:string){
  this.db=new DatabaseSync(file);
  this.db.exec(`PRAGMA busy_timeout=1500; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS checks(service TEXT,at INTEGER,ok INTEGER CHECK(ok IN(0,1)),ms REAL CHECK(ms>=0),PRIMARY KEY(service,at));
    CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,service TEXT,started INTEGER,ended INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS active ON incidents(service) WHERE ended IS NULL;
    CREATE INDEX IF NOT EXISTS incident_time ON incidents(service,started DESC);`);
  const columns=new Set(this.db.prepare('PRAGMA table_info(incidents)').all().map(row=>row.name));
  for(const column of ['start_fast REAL','start_slow REAL','start_errors INTEGER',
                       'start_count INTEGER','end_fast REAL','end_slow REAL']){
   if(!columns.has(column.split(' ')[0]))this.db.exec('ALTER TABLE incidents ADD COLUMN '+column);
  }
 }

 private sql(text:string):StatementSync {
  const old=this.statements.get(text);
  if(old)return old;
  const compiled=this.db.prepare(text);
  this.statements.set(text,compiled);
  return compiled;
 }

 record(service:Name,sample:Sample):void {
  if(!services.includes(service))throw Error('Invalid service');
  validate(sample);
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const last=this.sql('SELECT max(at) AS at FROM checks WHERE service=?').get(service)?.at;
   if(typeof last==='number'&&last>=sample.at)throw Error('Out of order');
   this.sql('INSERT INTO checks VALUES(?,?,?,?)').run(service,sample.at,sample.ok,sample.ms);
   const row=this.sql(`SELECT count(*) n,sum(1-ok) errors,
        count(*) FILTER(WHERE at>?) recent,coalesce(sum(1-ok) FILTER(WHERE at>?),0) failures
        FROM checks WHERE service=? AND at>?`).get(sample.at-SHORT,sample.at-SHORT,service,sample.at-LONG)!;
   const state=burn(Number(row.n),Number(row.errors),Number(row.recent),Number(row.failures),false);
   if(state.firing){
    this.sql(`INSERT OR IGNORE INTO incidents(service,started,start_fast,start_slow,start_errors,start_count)
              VALUES(?,?,?,?,?,?)`).run(service,sample.at,state.fast,state.slow,state.errors,state.count);
   }else if(state.ready){
    this.sql('UPDATE incidents SET ended=?,end_fast=?,end_slow=? WHERE service=? AND ended IS NULL')
      .run(sample.at,state.fast,state.slow,service);
   }
   this.sql('DELETE FROM checks WHERE service=? AND at<=?').run(service,sample.at-86_400_000);
   this.db.exec('COMMIT');
   this.windows.delete(service);
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }

 private inspect(service:Name,now:number,version:string):WindowData {
  const data=this.sql('SELECT at,ok,ms FROM checks WHERE service=? AND at>? AND at<=? ORDER BY at')
      .all(service,now-LONG,now) as Sample[];
  const last=data.at(-1)?.at??this.sql('SELECT max(at) AS at FROM checks WHERE service=? AND at<=?')
       .get(service,now)?.at;
  const latestAt=typeof last==='number'?last:null;
  const active=this.sql(`SELECT id FROM incidents WHERE service=? AND started<=? AND (ended IS NULL OR ended>?)
                         ORDER BY started DESC LIMIT 1`).get(service,now,now)?.id;
  const future=this.sql('SELECT min(at) AS at FROM checks WHERE service=? AND at>?').get(service,now)?.at;
  // Expire the aggregate before any window member changes or a stored future check becomes visible.
  const firstShort=data.find(x=>x.at>now-SHORT);
  const until=Math.min(typeof future==='number'?future:Infinity,
       firstShort?firstShort.at+SHORT:Infinity,data.length?data[0].at+LONG:Infinity,
       latestAt!==null&&latestAt+STALE>=now?latestAt+STALE+1:Infinity);
  return {from:now,until,version,data,active:typeof active==='number'?active:null,
          latestAt,metrics:evaluate(data,now)};
 }

 state(service:Name,now:number){
  validTime(now);
  if(!services.includes(service))throw Error('Invalid service');
  const local=this.sql('SELECT total_changes() AS changes').get()?.changes;
  const external=this.sql('PRAGMA data_version').get()?.data_version;
  const version=String(local)+'/'+String(external);
  let cached=this.windows.get(service);
  if(!cached||cached.from>now||now>=cached.until||cached.version!==version){
   this.db.exec('BEGIN');
   try{
    cached=this.inspect(service,now,version);
    this.db.exec('COMMIT');
   }catch(e){this.db.exec('ROLLBACK');throw e}
   this.windows.set(service,cached);
  }
  const {data,active,latestAt,metrics}=cached;
  const history=data.slice(-30).map(s=>({...s}));
  const latest=history.at(-1)??null;
  return {service,...metrics,ageMs:latestAt===null?null:now-latestAt,
          latest,history,activeIncident:active,guidance:guidance(metrics,latest,active)};
 }

 incidents(){return this.sql('SELECT * FROM incidents ORDER BY id DESC LIMIT 100').all()}
}

export async function check(url:string,timeout=600):Promise<Sample>{
 const parsed=new URL(url);
 if(parsed.protocol!=='http:'||parsed.hostname!=='127.0.0.1'||parsed.username||parsed.password||
    !parsed.port||!Number.isInteger(timeout)||timeout<1||timeout>60000)throw Error('Invalid local probe');
 const start=performance.now();
 let ok=0;
 try{
  const r=await fetch(parsed,{signal:AbortSignal.timeout(timeout),redirect:'error'});
  const reader=r.body?.getReader();
  if(reader){
   let size=0;
   try{
    if(r.status===200){
     while(size<=2){
      const chunk=await reader.read();
      if(chunk.done){ok=Number(size===2);break}
      for(const byte of chunk.value){
       if(size>1||byte!==(size===0?111:107)){size=3;break}
       size++;
      }
     }
    }
   }finally{await reader.cancel()}
  }
 }catch{ok=0}
 return {at:Date.now(),ms:Math.round((performance.now()-start)*100)/100,ok};
}

