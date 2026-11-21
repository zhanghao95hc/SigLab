import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'), files=[];
function scan(folder){for(const entry of fs.readdirSync(path.join(root,folder),{withFileTypes:true})){const p=folder+'/'+entry.name;if(entry.isDirectory())scan(p);else if(p!=='src/buildInfo.ts')files.push(p);}}
scan('src');scan('server');files.push('package.json','vite.config.ts');
const hash=createHash('sha256');for(const p of files.sort()){hash.update(p+'\0');hash.update(fs.readFileSync(path.join(root,p)));}
const buildId=hash.digest('hex').slice(0,24),version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
fs.writeFileSync(path.join(root,'src/buildInfo.ts'),`// Generated from source content before each production build.\nexport const buildId = '${buildId}';\nexport const courseVersion = '${version}';\n`);
console.log('Signal Lab '+version+' · '+buildId);
