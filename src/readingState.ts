import { lessonIds } from './courseSchema.ts';
export function validateScrollPositions(raw:unknown):Record<string,number>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('阅读位置无效');
 const rows=Object.entries(raw);
 if(rows.length>400||rows.some(([key,value])=>!/^[a-z]+:(principles|lab|challenge|references)(:[a-z0-9-]{1,40})?$/.test(key)||!lessonIds.includes(key.split(':')[0] as typeof lessonIds[number])||typeof value!=='number'||!Number.isFinite(value)||value<0||value>200000))throw Error('阅读位置无效');
 return Object.fromEntries(rows) as Record<string,number>;
}
export function validateReadingOpen(raw:unknown):Record<string,boolean>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('阅读展开状态无效');
 const rows=Object.entries(raw);if(rows.length>600||rows.some(([key,value])=>key.length>300||!lessonIds.some(id=>key.startsWith(id+':'))||typeof value!=='boolean'))throw Error('阅读展开状态无效');
 return Object.fromEntries(rows);
}
export function validateMosDraft(raw:unknown):string{if(typeof raw!=='string'||raw.length>2000)throw Error('MOS 笔记草稿无效');return raw;}
