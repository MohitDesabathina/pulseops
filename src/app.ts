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

