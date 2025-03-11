import {spawn,type ChildProcess} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';

async function port(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
 const address=s.address();if(!address||typeof address==='string')throw Error();
 await new Promise<void>(done=>s.close(()=>done()));return address.port;
}
export async function monitors(base:string,target:string){
 if(!/^127[.]0[.]0[.]1:[1-9][0-9]{0,4}$/.test(target)||Number(target.split(':')[1])>65535)throw Error('Invalid local target');
 const prom=await port();let graf=await port();while(prom===graf)graf=await port();
 const url='http://127.0.0.1:'+prom;
 const ui='http://127.0.0.1:'+graf;
 const dir=resolve(base).replaceAll('\\','/');
 for(const folder of ['provisioning/plugins','provisioning/alerting','provisioning/datasources','provisioning/dashboards','dashboards','grafdata','plugins','logs'])
  mkdirSync(dir+'/'+folder,{recursive:true});
 writeFileSync(dir+'/scrape.yml',`global:
  scrape_interval: 2s
scrape_configs:
  - job_name: pulseops
    static_configs:
      - targets: ['${target}']
`);
 writeFileSync(dir+'/provisioning/datasources/pulse.yaml',`apiVersion: 1
datasources:
  - name: Pulse
    type: prometheus
    uid: pulse
    access: proxy
    url: ${url}
    isDefault: true
    editable: false
`);
 writeFileSync(dir+'/provisioning/dashboards/pulse.yaml',`apiVersion: 1
providers:
  - name: pulse
    type: file
    options:
      path: '${dir.replaceAll("'","''")}/dashboards'
`);
 const panels=[
   ['pulse_up','Fresh check status'],['pulse_latency_ms','Latest latency (ms)'],
   ['pulse_burn_60s','One minute burn'],['pulse_burn_300s','Five minute burn'],
   ['pulse_p95_ms','Five minute p95 (ms)'],['pulse_p99_ms','Five minute p99 (ms)'],
   ['pulse_remaining_errors_300s','Remaining failure budget'],['pulse_active_incident','Open incident'],
   ['pulse_stale','Stale samples'],['pulse_storage_ok','Storage writes'],
   ['pulse_errors_300s','Five minute errors'],['pulse_gaps_300s','Sampling gaps']
 ].map(([expr,title],i)=>({
  title,id:i+1,type:'timeseries',
  datasource:{type:'prometheus',uid:'pulse'},targets:[{refId:'A',expr,legendFormat:'{{service}}'}],
  gridPos:{w:12,h:8,x:i%2*12,y:Math.floor(i/2)*8}
 }));
 writeFileSync(dir+'/dashboards/pulse.json',JSON.stringify({uid:'pulseops',title:'PulseOps',schemaVersion:39,
   refresh:'5s',time:{from:'now-15m',to:'now'},panels}));
 const suffix=process.platform==='win32'?'.exe':'';
 const status:Record<'prometheus'|'grafana','starting'|'ready'|'offline'>={prometheus:'starting',grafana:'starting'};
 const children:{proc:ChildProcess,pid:number|undefined,closed:Promise<void>}[]=[];
 const abort=new AbortController();
 function watch(proc:ChildProcess,name:keyof typeof status,endpoint:string){
  const closed=new Promise<void>(done=>proc.once('close',()=>{status[name]='offline';done()}));
  children.push({proc,pid:proc.pid,closed});
  proc.on('error',()=>{status[name]='offline'});
  proc.once('exit',()=>{status[name]='offline'});
  const probe=async()=>{
   if(abort.signal.aborted||!proc.pid||proc.exitCode!==null||proc.signalCode!==null)return;
   try{
    const res=await fetch(endpoint,{redirect:'error',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(1500)])});
    const ok=res.ok&&(name==='prometheus'?(await res.text()).includes('Ready'):(await res.json() as {database?:string}).database==='ok');
    if(!res.ok)await res.body?.cancel();
    if(proc.exitCode===null&&proc.signalCode===null)status[name]=ok?'ready':'offline';
   }catch{if(status[name]==='ready')status[name]='offline'}
   if(!abort.signal.aborted)setTimeout(probe,status[name]==='starting'?1200:10000).unref();
  };
  proc.once('spawn',()=>void probe());
 }
 async function stop(){
  abort.abort();
  await Promise.all(children.map(async({proc,pid,closed})=>{
   if(pid&&proc.pid===pid&&proc.exitCode===null&&proc.signalCode===null){
    proc.kill('SIGTERM');
    await Promise.race([closed,new Promise<void>(resolve=>setTimeout(resolve,5000).unref())]);
    if(proc.pid===pid&&proc.exitCode===null&&proc.signalCode===null){
     proc.kill('SIGKILL');await closed;
    }
   }
  }));
 }
 try{
 const p=spawn(resolve('.runtime/prom/prometheus'+suffix),['--config.file='+dir+'/scrape.yml','--storage.tsdb.path='+dir+'/promdata','--storage.tsdb.retention.time=1d','--web.listen-address=127.0.0.1:'+prom],{windowsHide:true,stdio:'inherit'});
 watch(p,'prometheus',url+'/-/ready');
 const g=spawn(resolve('.runtime/gf/bin/grafana'+suffix),['server','--homepath',resolve('.runtime/gf')],{
   windowsHide:true,stdio:'inherit',env:{...process.env,GF_SERVER_HTTP_ADDR:'127.0.0.1',GF_SERVER_HTTP_PORT:String(graf),
    GF_PATHS_DATA:dir+'/grafdata',GF_PATHS_LOGS:dir+'/logs',GF_PATHS_PLUGINS:dir+'/plugins',GF_PATHS_PROVISIONING:dir+'/provisioning',
    GF_AUTH_ANONYMOUS_ENABLED:'true',GF_AUTH_ANONYMOUS_ORG_ROLE:'Viewer',GF_AUTH_DISABLE_LOGIN_FORM:'true',
    GF_SECURITY_ADMIN_PASSWORD:crypto.randomUUID(),GF_DATABASE_WAL:'true',GF_ANALYTICS_REPORTING_ENABLED:'false',GF_ANALYTICS_CHECK_FOR_UPDATES:'false',
    GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES:'false',GF_PLUGINS_PREINSTALL_DISABLED:'true',GF_LOG_LEVEL:'info'}});
 watch(g,'grafana',ui+'/api/health');
 return {url,ui,status,stop};
 }catch(e){await stop();throw e}
}

