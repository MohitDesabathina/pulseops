import {createServer} from 'node:http';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {Store,services,check} from './store.ts';
import type {Name} from './store.ts';
import {monitors} from './monitors.ts';

const host='127.0.0.1';
const files:Record<string,string>={'/':'src/index.html','/app.js':'target/ui.js',
 '/react.js':'node_modules/react/umd/react.production.min.js','/dom.js':'node_modules/react-dom/umd/react-dom.production.min.js'};

export function permitted(address:string, authority:string|undefined, origin:string|undefined, site:string|undefined){
 return address!=='' && authority===address && (origin===undefined||origin==='http://'+address)
   && (!site||site==='same-origin'||site==='none');
}

export class WriteHealth {
 private readonly failed=new Set<Name>();
 record(name:Name,ok:boolean){if(ok)this.failed.delete(name);else this.failed.add(name)}
 ok(name:Name){return !this.failed.has(name)}
 summary(){return this.failed.size?'Storage write failed for '+[...this.failed].join(', '):'OK'}
}

type Health=ReturnType<Store['state']>&{storageOk:boolean};
export function metrics(states:Health[]){
 const lines=states.flatMap(s=>{
  const current=s.storageOk&&!s.stale;
  const readings={
   up:current?s.latest?.ok:null,latency_ms:current?s.latest?.ms:null,
   stale:Number(s.stale),storage_ok:Number(s.storageOk),sample_age_ms:s.ageMs,
   burn_60s:s.fast,burn_300s:s.slow,incident:Number(s.firing),active_incident:Number(s.activeIncident!=null),
   checks_300s:s.count,errors_300s:s.errors,remaining_errors_300s:s.remainingErrors,
   p95_ms:s.p95,p99_ms:s.p99,gaps_300s:s.gapCount
  };
  return Object.entries(readings).filter(([,v])=>Number.isFinite(v))
    .map(([k,v])=>'pulse_'+k+'{service="'+s.service+'"} '+v);
 });
 return lines.join('\n')+'\n';
}

async function run(){
 const id=process.env.PULSE_PROBE||'live';
 if(!/^(live|[a-f0-9]{32})$/.test(id))throw Error('Invalid runtime');
 const dir='.runtime/'+id;
 mkdirSync(dir,{recursive:true});
 const store=new Store(dir+'/checks.sqlite');
 const storage=new WriteHealth();
 const modes=new Map<Name,string>(),ends=new Map<Name,number>();
 const servers:ReturnType<typeof createServer>[]=[];
 const urls=new Map<Name,string>();
 const timers=new Map<Name,NodeJS.Timeout>();
 let marker:NodeJS.Timeout|undefined;
 let native:Awaited<ReturnType<typeof monitors>>|undefined;
 let closing=false;
 async function start(s:ReturnType<typeof createServer>){
  s.headersTimeout=5000;s.requestTimeout=10000;s.keepAliveTimeout=3000;
  s.listen(0,host);await once(s,'listening');servers.push(s);
  const a=s.address();if(!a||typeof a==='string')throw Error('No port');
  return host+':'+a.port;
 }
 function mode(name:Name){return (ends.get(name)??0)>Date.now()?modes.get(name):'normal'}
 async function cycle(name:Name){
  const result=await check(urls.get(name)!);
  if(closing)return;
  try{store.record(name,result);storage.record(name,true)}catch{storage.record(name,false)}
  timers.set(name,setTimeout(()=>{if(!closing)void cycle(name)},2000));
 }
 async function stop(){
  if(closing)return;
  closing=true;
  clearInterval(marker);
  timers.forEach(timer=>clearTimeout(timer));
  for(const server of servers){server.close();server.closeAllConnections()}
  try{await native?.stop()}finally{store.db.close()}
 }
 try{
  for(const name of services){
   let local='';
   const s=createServer((req,res)=>{
    if(req.headers.host!==local||req.method!=='GET'||req.url!=='/health'){
     res.writeHead(404);res.end();return;
    }
    const fault=mode(name);
    if(fault==='timeout'){
     const timer=setTimeout(()=>res.end('late'),1200);
     res.once('close',()=>clearTimeout(timer));return;
    }
    res.statusCode=fault==='failure'?503:200;
    res.end(fault==='failure'?'failed':'ok');
   });
   local=await start(s);
   urls.set(name,'http://'+local+'/health');
  }
  for(const name of services)void cycle(name);
  let address='';
  address=await start(createServer(async(req,res)=>{
   const path=req.url||'';
   const send=(code:number,body:string,mime='application/json')=>{
    res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store',
     'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
     'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
    res.end(body);
   };
   try{
    const site=req.headers['sec-fetch-site'];
    if(!permitted(address,req.headers.host,req.headers.origin,Array.isArray(site)?'invalid':site))return send(403,'{}');
    if(req.method==='POST'){
     if(req.headers['x-pulse']!=='local')return send(403,'{}');
     if(req.headers['transfer-encoding']||(req.headers['content-length']??'0')!=='0')return send(400,'{}');
     const parts=/^\/fault\/(catalog|checkout)\/(normal|failure|timeout)$/.exec(path);
     if(!parts)return send(400,'{}');
     const name=parts[1] as Name;
     modes.set(name,parts[2]);ends.set(name,parts[2]==='normal'?0:Date.now()+120000);
     return send(200,'{}');
    }
    if(req.method!=='GET')return send(405,'{}');
    if(Object.hasOwn(files,path))return send(200,await readFile(files[path],'utf8'),path==='/'?'text/html':'text/javascript');
    if(path!=='/api'&&path!=='/metrics')return send(404,'{}');
    const now=Date.now();
    const states=services.map(n=>({...store.state(n,now),mode:mode(n),storageOk:storage.ok(n),
        faultUntil:(ends.get(n)??0)>now?ends.get(n):null}));
    if(path==='/metrics')return send(200,metrics(states),'text/plain; version=0.0.4');
    return send(200,JSON.stringify({states,incidents:store.incidents(),storage:storage.summary(),
        prom:native?.url,grafana:native?.ui,native:native?.status}));
   }catch{send(503,'{}')}
  }));
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  native=await monitors(dir,address);
  if(closing){await native.stop();return}
  console.log('PulseOps http://'+address);
  if(id!=='live'){
   const round=process.env.PULSE_ROUND==='again'?'2':'';
   writeFileSync(dir+'/ready'+round,'http://'+address);
   marker=setInterval(()=>{if(existsSync(dir+'/stop'+round)||process.uptime()>400)void stop()},200);
  }
 }catch(error){await stop();throw error}
}

if(import.meta.main)await run();

