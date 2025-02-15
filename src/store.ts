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

