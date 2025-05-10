type Check = {at:number; ok:number; ms:number};
type Service = {
  service:'catalog'|'checkout'; mode:string; faultUntil:number|null; storageOk:boolean;
  ready:boolean; firing:boolean; history:Check[]; latest:Check|null; stale:boolean;
  fast:number|null; slow:number|null; availability:number|null; count:number;
  shortCount:number; shortErrors:number; errors:number; allowedErrors:number; remainingErrors:number;
  p50:number|null; p95:number|null; p99:number|null; ageMs:number|null; gapCount:number; maxGapMs:number;
  activeIncident:number|null; guidance:string;
};
type Incident = {
  id:number; service:string; started:number; ended:number|null;
  start_fast:number|null; start_slow:number|null; start_errors:number|null; start_count:number|null;
  end_fast:number|null; end_slow:number|null;
};
type Overview = {
  states:Service[]; incidents:Incident[]; storage:string; prom?:string; grafana?:string;
  native:{prometheus:string; grafana:string};
};
const h=React.createElement;
const burn=(value:number|null)=>value==null?'—':value.toFixed(1)+'×';
const ms=(value:number|null)=>value==null?'—':value.toFixed(1)+' ms';
const seconds=(value:number|null)=>value==null?'—':(value/1000).toFixed(1)+' s';
const utc=(value:number)=>new Date(value).toISOString().slice(0,19).replace('T',' ');
function initialDark(){
  if(location.hash)return location.hash==='#dark';
  try{return localStorage.dark==='true'}catch{return false}
}

function readings(className:string,cells:[string,string,string?][]){
  return h('dl',{className},...cells.map(([label,value,style])=>
    h('div',{key:label},h('dt',null,label),h('dd',{className:style},value))));
}

function Checks({samples}:{samples:Check[]}){
  if(!samples.length)return h('p',{className:'empty'},'No samples in the current window.');
  const max=Math.max(...samples.map(s=>s.ms));
  const step=560/samples.length;
  return h('div',{className:'history'},
    h('div',{className:'track'},h('b',null,'Response time · '+samples.length+' recent checks'),
      h('small',null,'Peak '+ms(max))),
    h('svg',{viewBox:'0 0 560 100',preserveAspectRatio:'none',role:'img',
      'aria-label':'Response time bars in sample order. Failed checks have a cross. See the check table for exact values.'},
      h('line',{x1:0,x2:560,y1:96,y2:96,stroke:'var(--line)'}),
      ...samples.map((sample,i)=>{
        const height=Math.max(3,sample.ms/(max||1)*74);
        const color=sample.ok?'var(--ok)':'var(--fail)';
        const center=step*(i+.5),width=Math.min(22,step*.76);
        return h('g',{key:sample.at},
          h('title',null,utc(sample.at)+' UTC · '+ms(sample.ms)+(sample.ok?' OK':' Failed')),
          h('rect',{x:center-width/2,y:96-height,width,height,rx:2,fill:color}),
          sample.ok?null:h('path',{d:'M'+(center-4)+' 5l8 8m0-8-8 8',stroke:color,strokeWidth:2}));
      })),
    h('div',{className:'track'},h('small',null,utc(samples[0].at).slice(11)+' UTC'),
      h('small',null,'× Failure'),h('small',null,utc(samples.at(-1)!.at).slice(11)+' UTC')));
}

function monitorTable(label:string,titles:string[],rows:React.ReactNode){
  return h('div',{className:'scroll',tabIndex:0,role:'region','aria-label':label},
    h('table',{'aria-label':label},h('thead',null,h('tr',null,...titles.map(t=>h('th',{key:t,scope:'col'},t)))),
      h('tbody',null,rows)));
}

type ChangeFault = (name:Service['service'],mode:string)=>Promise<void>;
function ServiceCard({service:s,change,busy}:{service:Service;change:ChangeFault;busy:boolean}){
  const level=s.stale||!s.latest?'warm':s.latest.ok?'good':'bad';
  const alert=s.stale?'Stale':s.firing?'Firing':s.ready?'Clear':'Warming';
  const budget=s.remainingErrors<0?Math.abs(s.remainingErrors)+' over budget':s.remainingErrors+' failures left';
  return h('section',{className:'service','aria-label':s.service+' health'},
    h('div',{className:'row'},h('h2',null,s.service),
      h('strong',{className:level},s.stale?'Stale':!s.latest?'Waiting':s.latest.ok?'Healthy':'Failing')),
    readings('stats',[
      ['Availability',s.availability==null?'—':(100*s.availability).toFixed(2)+'%'],
      ['Last check',ms(s.latest?.ms??null)],['Alert',alert,s.firing?'bad':s.stale?'warm':'']
    ]),
    h(Checks,{samples:s.history}),
    readings('latency',[['p50 · 5 min',ms(s.p50)],['p95 · 5 min',ms(s.p95)],['p99 · 5 min',ms(s.p99)]]),
    h('div',{className:'budget',id:'budget-'+s.service},
      h('div',{className:'row'},h('h3',null,'5-minute error budget'),
        h('strong',{className:s.remainingErrors<0?'bad':s.stale?'warm':'good'},s.count?budget:'No samples')),
      h('p',null,s.errors+' failed / '+s.count+' checks · '+s.allowedErrors+' allowed · Last sample '+seconds(s.ageMs)+' ago'),
      h('p',null,'Burn rate: '+burn(s.fast)+' over 1 min ('+s.shortErrors+'/'+s.shortCount+' failed) · '+burn(s.slow)+' over 5 min'),
      s.gapCount?h('p',{className:'warm'},s.gapCount+' sample intervals over 5 s · Largest '+seconds(s.maxGapMs)):null,
      s.storageOk===false?h('p',{className:'bad'},'Storage error. Persisted readings may be incomplete.'):null,
      h('div',{className:'callout '+(s.firing?'bad':s.stale||!s.ready||s.remainingErrors<0?'warm':'good')},
        s.activeIncident!=null?'Incident #'+s.activeIncident+' · ':'',s.guidance)),
    h('label',{className:'fault'},'Demo response',
      h('select',{id:'fault-'+s.service,value:s.mode,disabled:busy,'aria-label':s.service+' demo response',
        onChange:(e:React.ChangeEvent<HTMLSelectElement>)=>void change(s.service,e.currentTarget.value)},
        h('option',{value:'normal'},'Normal'),h('option',{value:'failure'},'HTTP 503'),h('option',{value:'timeout'},'Timeout'))),
    s.mode!=='normal'&&s.faultUntil?h('p',null,'Auto-reset at '+utc(s.faultUntil)+' UTC'):null,
    h('details',null,h('summary',null,'Check history · latest first'),
      monitorTable(s.service+' checks',['Time · UTC','Outcome','Latency'],
        [...s.history].reverse().map(sample=>h('tr',{key:sample.at},
          h('td',null,utc(sample.at)),h('td',null,sample.ok?'OK':'Failed'),h('td',null,ms(sample.ms)))))));
}

function exportIncidents(items:Incident[]){
  const columns:(keyof Incident)[]=['id','service','started','ended','start_fast','start_slow','start_errors','start_count','end_fast','end_slow'];
  const lines=items.map(i=>columns.map(k=>i[k]??'').join(','));
  const csv=[columns.join(','),...lines].join('\r\n')+'\r\n';
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  link.download='pulseops-incidents.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

function Timeline({items}:{items:Incident[]}){
  const [service,filterService]=React.useState('all');
  const [state,filterState]=React.useState('all');
  const visible=items.filter(i=>(service==='all'||i.service===service)&&
    (state==='all'||state===(i.ended==null?'open':'resolved')));
  return h('section',{className:'timeline'},
    h('div',{className:'row'},h('h2',null,'Incident timeline'),
      h('button',{id:'export',disabled:!visible.length,onClick:()=>exportIncidents(visible)},'Export CSV ↓')),
    h('div',{className:'filters'},
      h('label',null,'Service',h('select',{id:'service',value:service,
        onChange:(e:React.ChangeEvent<HTMLSelectElement>)=>filterService(e.currentTarget.value)},
        h('option',{value:'all'},'All services'),h('option',{value:'catalog'},'Catalog'),h('option',{value:'checkout'},'Checkout'))),
      h('label',null,'Status',h('select',{id:'state',value:state,
        onChange:(e:React.ChangeEvent<HTMLSelectElement>)=>filterState(e.currentTarget.value)},
        h('option',{value:'all'},'All statuses'),h('option',{value:'open'},'Open'),h('option',{value:'resolved'},'Resolved'))),
      h('p',null,visible.length+' matches · Latest 100 incidents')),
    !visible.length?h('p',{className:'empty'},items.length?'No matches for these filters.':'No incidents recorded.'):
      monitorTable('Filtered incidents',['ID','Service','Status','Start · UTC','End · UTC','Duration','Start burn · 1m / 5m','End burn · 1m / 5m','Initial errors'],
        visible.map(i=>h('tr',{className:'incident',key:i.id},
          h('td',null,'#'+i.id),h('td',null,i.service),
          h('td',null,h('strong',{className:i.ended==null?'bad':'good'},i.ended==null?'Open':'Resolved')),
          h('td',null,utc(i.started)),h('td',null,i.ended==null?'—':utc(i.ended)),
          h('td',null,i.ended==null?'Ongoing':seconds(i.ended-i.started)),
          h('td',null,burn(i.start_fast)+' / '+burn(i.start_slow)),
          h('td',null,burn(i.end_fast)+' / '+burn(i.end_slow)),
          h('td',null,i.start_errors==null?'—':i.start_errors+' / '+i.start_count)))),
    h('p',null,'Missing measurements show as —. CSV times are Unix milliseconds. Open incidents remain visible during stale periods.'));
}
function App(){
  const [info,update]=React.useState<Overview>();
  const [error,warn]=React.useState('');
  const [note,notice]=React.useState('');
  const [dark,theme]=React.useState(initialDark);
  const [paused,pause]=React.useState(false);
  const [busy,wait]=React.useState(false);
  const serial=React.useRef(0);
  React.useEffect(()=>{
    document.body.classList.toggle('dark',dark);
    try{localStorage.dark=String(dark)}catch{}
  },[dark]);
  async function refresh(){
    const id=++serial.current;
    try{
      const response=await fetch('/api',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error();
      const data:Overview=await response.json();
      if(id!==serial.current)return;
      update(data);
      warn(data.storage==='OK'?'':data.storage);
    }catch{
      if(id===serial.current)warn('Connection lost. The displayed snapshot may be stale.');
    }
  }
  React.useEffect(()=>{
    if(paused||busy)return;
    let stopped=false,timer:number|undefined;
    async function poll(){
      await refresh();
      if(!stopped)timer=window.setTimeout(poll,1500);
    }
    void poll();
    return ()=>{stopped=true;serial.current++;window.clearTimeout(timer)};
  },[paused,busy]);
  async function change(service:Service['service'],mode:string){
    if(busy)return;
    wait(true);
    notice('Applying demo response…');
    try{
      const r=await fetch('/fault/'+service+'/'+mode,{method:'POST',headers:{'X-Pulse':'local'},signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error();
      notice(service+' demo response set to '+mode+'.');
    }catch{notice('Could not confirm the demo response. Refresh the snapshot.')}
    finally{if(paused)await refresh();wait(false)}
  }
  return h(React.Fragment,null,
    h('header',null,h('div',{className:'wrap'},
      h('div',{className:'brand'},h('svg',{width:35,height:35,viewBox:'0 0 36 36','aria-hidden':true},
        h('path',{d:'M4 19h7l4-12 6 22 4-13 2 3h5',stroke:'currentColor',strokeWidth:2.4,strokeLinejoin:'round',fill:'none'})),
        h('b',null,'Pulse',h('span',null,'Ops'))),
      h('nav',null,
        info?.prom?h('a',{href:info.prom,target:'_blank',rel:'noreferrer'},'Prometheus ↗'):null,
        info?.grafana?h('a',{href:info.grafana+'/d/pulseops',target:'_blank',rel:'noreferrer'},'Grafana ↗'):null,
        h('button',{onClick:()=>theme(!dark)},dark?'Light mode':'Dark mode')))),
    h('main',null,
      h('div',{className:'intro'},h('h1',null,'Service health'),
        h('p',null,'99% availability objective · Synthetic HTTP checks · Faults reset after 2 minutes'),
        info?.native?h('small',null,'Prometheus '+info.native.prometheus+' · Grafana '+info.native.grafana+(paused?' · Snapshot paused':'')):null),
      h('div',{role:'status'},error?h('div',{className:'error'},error):null,note?h('p',null,note):null),
      info?h('article',null,...info.states.map(s=>h(ServiceCard,{key:s.service,service:s,change,busy}))):h('p',null,'Loading local service checks…'),
      h('div',{className:'row track'},h('small',null,paused?'Display paused. Checks continue.':'Live · Snapshot every 1.5 seconds'),
        h('div',{className:'group'},h('button',{id:'pause',disabled:busy,onClick:()=>pause(!paused)},paused?'Resume updates':'Pause updates'),
          h('button',{id:'refresh',disabled:busy,onClick:()=>void refresh()},'Refresh'))),
      info?h(Timeline,{items:info.incidents}):null,
      h('footer',null,'Alert rules require at least 3 checks in 1 minute and 5 checks in 5 minutes. Burn must reach 14× and 6× respectively. The whole-check budget is 1% of observed checks, rounded down. Sample gaps can hide failures.')));
}
(ReactDOM as unknown as typeof import('react-dom/client')).createRoot(document.getElementById('root')!).render(h(App));

