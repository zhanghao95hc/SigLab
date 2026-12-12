import { playwrightCliPath, uiBrowserArgs, readProjectBackup, prepareLegacyWorkbenchCode } from './ui-test-runtime.mjs';
// Exercises the course with the repository Playwright CLI.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lessonIds } from '../src/courseSchema.ts';
const execute=promisify(execFile),origin=process.argv[2]||'http://127.0.0.1:5190';
if(new URL(origin).hostname!=='127.0.0.1')throw Error('Use an exact localhost course URL.');
const cli = playwrightCliPath();
const artifacts=path.resolve(process.env.ARTIFACT_DIR||path.join(os.tmpdir(),'signal-lab-ui-'+Date.now())),session='signal-lab-check-'+Date.now();fs.mkdirSync(artifacts,{recursive:true});
const report={origin,artifacts,steps:[]};
fs.writeFileSync(path.join(artifacts,'invalid-project.json'),JSON.stringify({format:'signal-lab-project',version:999}));
const command=async args=>(await execute(process.execPath,[cli,...args,'-s='+session,'--raw'],{cwd:artifacts,windowsHide:true,timeout:180000,maxBuffer:16*1024*1024})).stdout;
async function step(name,body){
 const source=`async(page)=>{const origin=${JSON.stringify(origin)},artifacts=${JSON.stringify(artifacts.replaceAll('\\','/'))};const check=(ok,message)=>{if(!ok)throw Error(message);};const go=async(lesson,tab,topic)=>{await page.goto(origin+'/#'+lesson+'/'+tab+'/'+topic);await page.locator('#lesson-content[data-course-page="'+topic+'"]').waitFor();};${body}}`;
 const stdout=await command(['run-code',source]);let result;try{result=JSON.parse(stdout.trim());}catch{throw Error(name+': '+stdout.slice(0,4000));}report.steps.push({name,result});console.log('PASS '+name+' '+JSON.stringify(result).slice(0,500));fs.writeFileSync(path.join(artifacts,'ui-results.json'),JSON.stringify(report,null,2));return result;
}
try{
 await command(['open',origin+'/#intro',...uiBrowserArgs()]);
 await command(['run-code',prepareLegacyWorkbenchCode]);
 await step('15 chapters / 60 tabs / 125 diagram steps / 45 A-B experiments',`
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:1440,height:1000});
 let steps=0,topics=0,experiments=0;const ids=['intro','device','mos','bias','folded','opamp','noise','sampling','comparator','dac','sar','architectures','delta','sram','digital'];
 for(const id of ids){await page.goto(origin+'/#'+id);await page.locator('#lesson-content[data-course-page="concepts"]').waitFor();check(await page.title()==='Signal Lab · 信号实验室','Wrong page title');check(await page.getByRole('tab',{name:'原理讲解',exact:true}).getAttribute('aria-selected')==='true','Principles must be first');await go(id,'principles','figures');await page.locator('.principle-guide').waitFor();
 const buttons=page.getByRole('group',{name:'本章图解主题'}).getByRole('button'),count=await buttons.count();
 for(let j=0;j<(count||1);j++){if(count)await buttons.nth(j).click();topics++;const index=page.locator('.guide-step-index');if(!await index.evaluate(e=>e.open))await index.locator('summary').click();const choices=page.getByRole('group',{name:'工作过程步骤'}).getByRole('button');for(let k=0;k<await choices.count();k++){await choices.nth(k).click();check(await page.locator('.principle-step-detail').getAttribute('data-step')===String(k+1),'Step mismatch '+id);steps++;}}
 for(const tab of ['交互实验','设计挑战','参考阅读']){await page.getByRole('tab',{name:tab,exact:true}).click();if(tab==='交互实验'){await page.getByRole('region',{name:'本章实验路线'}).waitFor();await page.getByLabel('选择本章子页').selectOption('explore');for(let k=0;k<3;k++){await page.getByRole('group',{name:'短实验选择'}).getByRole('button').nth(k).click();const start=page.getByRole('button',{name:'开始这个实验',exact:true});if(await start.isVisible())await start.click();await page.getByRole('button',{name:'试试 B 条件',exact:true}).click();await page.getByRole('button',{name:'看结果与解释',exact:true}).click();check(await page.locator('.explore-result').isVisible(),'Missing explanation');experiments++;}}
 check((await page.getByRole('tabpanel').innerText()).length>100,'Blank tab '+id);check(!await page.getByText('这部分课程暂时无法加载',{exact:true}).count(),'Lesson boundary error');check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Overflow '+id);}}
 check(steps===125&&topics===25&&experiments===45,'Incomplete course traversal');check(!errors.length,errors.join(' / '));return{chapters:15,tabs:60,topics,steps,experiments,errors};`);
 await step('Bias configuration, guide step and reload retention',`
 await go('folded','principles','figures');await page.locator('.principle-guide').waitFor();
 await page.getByRole('group',{name:'本章图解主题'}).getByRole('button').first().click();const index=page.locator('.guide-step-index');if(!await index.evaluate(e=>e.open))await index.locator('summary').click();await page.getByRole('group',{name:'工作过程步骤'}).getByRole('button').nth(2).click();
 await go('folded','principles','model');const formula=page.locator('.theory-model-topic').nth(1);if(!await formula.evaluate(e=>e.open))await formula.locator('summary').click();
 await go('folded','lab','bias-generator');const lab=page.locator('#bias-generator-lab');await lab.waitFor();await lab.getByRole('button',{name:'VBP',exact:true}).click();await lab.getByRole('button',{name:'同位管：受控漏压复制',exact:true}).click();await lab.getByRole('spinbutton',{name:'复制比例 k',exact:true}).fill('0.75');await lab.getByRole('spinbutton',{name:'复制比例 k',exact:true}).blur();
 await go('folded','principles','figures');check(await page.locator('.principle-step-detail').getAttribute('data-step')==='3','Reading step lost');await page.locator('.guide-observation').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/principles-desktop.png'});
 await go('folded','lab','bias-generator');check(await lab.getByRole('spinbutton',{name:'复制比例 k',exact:true}).inputValue()==='0.75','Tab lost config');await page.reload();await lab.waitFor();check(await lab.getByRole('button',{name:'VBP',exact:true}).getAttribute('aria-pressed')==='true','Reload lost bias kind');const scale=await lab.getByRole('spinbutton',{name:'复制比例 k',exact:true}).inputValue();
 await go('folded','principles','model');check(await formula.evaluate(e=>e.open),'Expanded formula state lost');
 await go('folded','principles','figures');check(await page.locator('.principle-step-detail').getAttribute('data-step')==='3','Reload lost guide step');await page.mouse.move(1000,700);await page.mouse.wheel(0,400);await page.evaluate(()=>window.scrollTo(0,1800));await page.waitForTimeout(400);const savedY=await page.evaluate(()=>scrollY);await go('folded','lab','bias-generator');await page.goBack();await page.locator('.principle-guide').waitFor();await page.waitForTimeout(900);const restoredY=await page.evaluate(()=>scrollY);check(Math.abs(restoredY-savedY)<4,'Reading scroll position lost');return{step:3,kind:'VBP',scale,savedY,restoredY};`);
 await step('SPICE result completes after navigation / same-power comparison',`
 await go('opamp','lab','spice');await page.locator('.opamp-mos-spice').waitFor();await page.locator('.parameter-panel').getByRole('button',{name:'重置',exact:true}).click();
 const notebook=page.getByText('MOS 实验记录与可复现配置',{exact:true});await notebook.click();await page.getByRole('textbox',{name:'MOS 设计笔记',exact:true}).fill('MOS 草稿：回来继续核对建立时间。');const requests=[0,1].map(mode=>page.waitForResponse(r=>r.url().endsWith('/api/spice')&&r.request().method()==='POST'&&r.request().postDataJSON()?.params?.mode===mode,{timeout:90000}));await page.getByRole('button',{name:'运行两种补偿',exact:true}).click();await page.getByRole('tab',{name:'原理讲解',exact:true}).click();await Promise.all(requests);await go('opamp','lab','spice');await page.locator('.opamp-mos-spice .spice-result').waitFor();check(await page.getByRole('textbox',{name:'MOS 设计笔记',exact:true}).inputValue()==='MOS 草稿：回来继续核对建立时间。','MOS notebook draft lost');check(await page.getByRole('table',{name:'MOS 补偿对比',exact:true}).locator('tbody tr').count()===2,'Both results must survive navigation');
 await page.route('**/api/spice',route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'回归模拟故障',log:'QA controlled engine failure'})}));await page.getByRole('button',{name:'运行当前 MOS',exact:true}).click();await page.getByRole('alert').filter({hasText:'回归模拟故障'}).waitFor();check(await page.locator('.opamp-mos-spice .spice-result').count()===1,'Failure erased successful result');check((await page.locator('.opamp-mos-spice > .spice-log').textContent()).includes('QA controlled engine failure'),'Failure log lost');await page.unroute('**/api/spice');await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/spice')&&r.request().method()==='POST'),page.getByRole('button',{name:'运行当前 MOS',exact:true}).click()]);await go('opamp','lab','fair-power');await page.getByRole('button',{name:'运行同功耗补偿对比',exact:true}).click();await page.getByText('两组实际静态功耗均匹配到目标的 ±1% 内。',{exact:true}).waitFor({timeout:120000});check(await page.getByRole('table',{name:'同总功耗 MOS 补偿对比'}).locator('tbody tr').count()===2,'Same-power table incomplete');await page.locator('.fair-power').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/same-power-desktop.png'});return{retainedMosResults:2,matchedPowerRows:2,intentionalHttp400:1,failureLogPreserved:true,retrySucceeded:true,mosDraftRetained:true};`);
 await step('SRAM peripheral retention, actual connected column and linked cursors',`
 await go('sram','lab','peripherals');await page.locator('#sram-peripherals').waitFor();await page.getByRole('group',{name:'辅助电路选择'}).getByRole('button',{name:'时钟锁存感测',exact:true}).click();await page.getByRole('spinbutton',{name:'辅助输入差分',exact:true}).fill('20');await page.getByRole('spinbutton',{name:'辅助输入差分',exact:true}).blur();await page.getByRole('tab',{name:'原理讲解',exact:true}).click();await go('sram','lab','peripherals');check(await page.getByRole('spinbutton',{name:'辅助输入差分',exact:true}).inputValue()==='20','Peripheral config lost');
 await go('sram','lab','column');await page.getByRole('button',{name:'运行完整 SRAM 列 SPICE',exact:true}).click();await page.locator('.sram-column-lab .success-line').waitFor({timeout:60000});const column=page.locator('.sram-column-lab');await column.getByRole('button',{name:'读数游标',exact:true}).first().click();check(await column.locator('.plot-cursor').count()===2,'Column cursors are not linked');await column.locator('.plot-cursor input').first().press('ArrowRight');const positions=await column.locator('.plot-cursor input').evaluateAll(es=>es.map(e=>e.value));check(positions[0]===positions[1],'Linked cursor positions differ');await column.scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/sram-column-desktop.png'});return{peripheralDiffMv:20,columns:26,linkedPositions:positions};`);
 await step('Self bias, real MOS CMFB and common/differential loop plots',`
 await go('folded','lab','startup');await page.getByRole('button',{name:'运行自偏置与启动 SPICE',exact:true}).click();await page.locator('.bias-system-lab .success-line').waitFor({timeout:60000});await go('folded','lab','spice');await page.getByRole('button',{name:'运行折叠共源共栅 SPICE',exact:true}).click();await page.locator('svg[aria-label="MOS 共模回路"]').waitFor({timeout:60000});check(await page.locator('svg[aria-label="MOS 差模单位反馈回路"]').count()===1,'Missing actual differential loop');return{selfBias:true,mosCommonLoop:true,mosDifferentialLoop:true};`);
 await step('Cross-chapter project, finite conversions and buffer failure scenario',`
 await go('sampling','lab','acquisition');await page.getByRole('button',{name:'试试缓存溢出',exact:true}).click();await page.getByRole('button',{name:'控制与缓存',exact:true}).click();check(await page.getByRole('spinbutton',{name:'联合项目缓存读取速率',exact:true}).inputValue()==='20','Scenario not applied');await go('digital','lab','acquisition');check(await page.getByRole('spinbutton',{name:'联合项目缓存读取速率',exact:true}).inputValue()==='20','Shared project is not shared');return{sharedConsumeKHz:20};`);
 await step('Whole project backup and checked restoration',`
 await page.locator('.topbar').getByRole('button',{name:/实验记录/}).click();await page.locator('#notebook').fill('浏览器回归验证：笔记与专题参数共同恢复。');await page.getByRole('button',{name:'保存当前实验',exact:true}).click();await page.getByLabel('附带仿真结果、完整日志与蒙特卡洛批次',{exact:true}).check();const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'导出整个学习项目',exact:true}).click();const download=await downloadPromise;await download.saveAs(artifacts+'/project-backup.json');await page.getByRole('button',{name:'关闭弹窗',exact:true}).click();await page.getByRole('spinbutton',{name:'联合项目缓存读取速率',exact:true}).fill('50');await page.getByRole('spinbutton',{name:'联合项目缓存读取速率',exact:true}).blur();await page.locator('.topbar').getByRole('button',{name:/实验记录/}).click();const recordCount=await page.locator('.record').count();await page.getByLabel('学习项目备份文件',{exact:true}).setInputFiles(artifacts+'/invalid-project.json');await page.locator('.project-backup p[role=status]').filter({hasText:'导入失败'}).waitFor();check((await page.locator('.project-backup p[role=status]').innerText()).includes('导入失败'),'Invalid project accepted');check(await page.locator('.record').count()===recordCount,'Invalid project changed records');await page.getByLabel('学习项目备份文件',{exact:true}).setInputFiles(artifacts+'/project-backup.json');await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.getByRole('button',{name:'恢复此学习项目',exact:true}).click()]);await page.locator('#acquisition-project').waitFor();check(await page.getByRole('spinbutton',{name:'联合项目缓存读取速率',exact:true}).inputValue()==='20','Project import did not restore shared configuration');return{download:download.suggestedFilename(),restoredConsumeKHz:20};`);
 await step('15 chapters on mobile / no page overflow / reading layout',`
 await page.setViewportSize({width:390,height:844});const ids=['intro','device','mos','bias','folded','opamp','noise','sampling','comparator','dac','sar','architectures','delta','sram','digital'];const heights={};for(const id of ids){await go(id,'principles','figures');await page.locator('.principle-guide').waitFor();check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile principles overflow '+id);heights[id]=await page.evaluate(()=>document.documentElement.scrollHeight);await go(id,'lab','core');await page.locator('[data-main-observation]').waitFor();check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile lab overflow '+id);}
 await go('opamp','principles','figures');await page.locator('.principle-guide').waitFor();await page.getByRole('group',{name:'读图区域'}).getByRole('button',{name:'关键波形',exact:true}).click();await page.locator('.guide-key-waveform').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/principles-mobile.png'});await page.getByRole('button',{name:'打开课程导航',exact:true}).click();await page.keyboard.press('Escape');check(await page.getByRole('button',{name:'打开课程导航',exact:true}).getAttribute('aria-expanded')==='false','Mobile navigation did not close');return{chapters:15,viewport:'390x844',principleHeights:heights};`);
 await step('Technical reading, temporary formula results and lab order',`
 await page.setViewportSize({width:1360,height:870});
 await go('folded','principles','concepts');
 await page.locator('.principle-links').getByRole('link',{name:/公式与模型/}).click();
 const search=page.getByRole('textbox',{name:'搜索本章公式和概念'});
 await search.waitFor();
 const openTopics=()=>page.locator('.theory-model-topic[open] summary').allTextContents();
 const before=await openTopics();
 await search.fill('I_F');
 await page.locator('.theory-model-topic[open] .katex').first().waitFor();
 check((await openTopics()).some(t=>t.includes('电流预算')),'Missing folded current formula');
 await page.getByRole('button',{name:'清除搜索'}).click();
 check(JSON.stringify(await openTopics())===JSON.stringify(before),'Search changed saved topics');
 await page.locator('.experiment-preview a').click();
 await page.locator('#lesson-content[data-course-page="core"] .lab-check summary').click();
 await page.getByRole('link',{name:'回看公式与模型'}).click();
 await search.waitFor();
 await page.setViewportSize({width:390,height:844});
 await go('intro','principles','derivation');
 await page.locator('.derivation-equations .katex math').first().waitFor({state:'attached'});
 check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile derivation overflow');
 await go('sram','lab','overview');
 const first=await page.locator('.course-directory a').first().getAttribute('href');
 const next=page.locator('.course-page-arrows a[aria-label^="下一子页"]');
 check(first==='#sram/lab/operations'&&first===await next.getAttribute('href'),'Directory order differs from arrows');
 await next.click();
 await page.locator('#lesson-content[data-course-page="operations"]').waitFor();
 check(await next.getAttribute('href')==='#sram/lab/core','Expected 6T experiment next');
 check(await page.locator('.course-subpage-picker option:checked').getAttribute('value')==='operations','Picker out of sync');
 return {symbol:'I_F',firstLab:first};`);
 await step('Reading path, optional topics and self-check',`
 await page.setViewportSize({width:625,height:889});
 await go('folded','principles','model');
 await page.locator('.model-focus .katex').first().waitFor();
 check(await page.locator('.principle-links a:visible').count()===4,'Missing reading steps');
 check(await page.locator('.theory-model-topic').count()===4,'Too many initial topics');
 const search=page.getByRole('textbox',{name:'搜索本章公式和概念'});
 await search.fill('VBPC');
 check((await page.locator('.theory-model-topic[open] summary').allTextContents()).some(t=>t.includes('源位移')),'Hidden topic not found');
 await search.press('Escape');
 check(await page.locator('.theory-model-topic').count()===4,'Search did not restore main path');
 const picker=page.getByRole('combobox',{name:'进阶选读'});
 await picker.selectOption('performance-guide');
 await page.locator('[data-course-page="performance-guide"]').waitFor();
 await page.locator('.course-continuation a[href="#folded/principles/model"]').click();
 await page.locator('[data-course-page="model"] .course-continuation a[href="#folded/principles/self-test"]').click();
 const reveal=page.locator('.check-prediction');
 await reveal.waitFor();
 check(!await reveal.locator('p').isVisible(),'Self-test answer visible too early');
 await reveal.locator('summary').click();
 check(await reveal.locator('p').isVisible(),'Missing self-test answer');
 await page.locator('.course-continuation a').last().click();
 await page.locator('[data-course-page="overview"] .course-directory').waitFor();
 return {readingSteps:4,initialTopics:4,optionalSearch:'VBPC'};`);
 await step('All model and derivation formulas at phone width',`
 await page.setViewportSize({width:390,height:844});
 const counts={model:0,derivation:0,focus:0};
 for(const id of ${JSON.stringify(lessonIds)})for(const topic of ['model','derivation']){
  await go(id,'principles',topic);
  if(topic==='model'){
   await page.locator('.model-focus .katex math').first().waitFor({state:'attached'});
   counts.focus++;
   const more=page.locator('.other-topics');
   if(!await more.evaluate(d=>d.open))await more.locator('summary').click();
   await more.locator('.reading-topic').first().waitFor();
  }
  const panels=page.locator('.reading-topic');
  await panels.first().waitFor();
  await panels.evaluateAll(items=>items.forEach(d=>{if(!d.open)d.querySelector('summary').click();}));
  await page.waitForFunction(topic=>Array.from(document.querySelectorAll('.reading-topic')).every(d=>
   d.open&&d.querySelector(topic==='model'?'.model-explanation':'.derivation-equations .katex math')),topic);
  await page.evaluate(()=>document.fonts.ready);
  const layout=await page.locator('.reading-topic .formula').evaluateAll(formulas=>({
   count:formulas.length,rendered:formulas.every(f=>f.querySelector('math')&&!f.querySelector('.katex-error')),
   overflow:document.documentElement.scrollWidth>innerWidth+1||
    Array.from(document.querySelectorAll('.formula .katex-display')).some(d=>d.scrollWidth>d.clientWidth+2)
  }));
  check(layout.rendered&&!layout.overflow,'Formula rendering or overflow in '+id+'/'+topic);
  counts[topic]+=layout.count;
 }
 return counts;`);
 await step('Course navigation, stage artwork and responsive toolbar',`
 await page.setViewportSize({width:1360,height:870});
 await go('opamp','lab','overview');
 await page.locator('.engine-light[data-engine="ready"]').waitFor();
 await page.locator('.course-directory').waitFor();
 const art=await page.locator('.route-intro img').evaluateAll(async images=>{
   await Promise.all(images.map(img=>img.decode()));
   return images.map(img=>img.currentSrc);
 });
 check(new Set(art).size===3,'Missing stage illustration');
 const rail=page.locator('#course-navigation');
 const before=await page.locator('.course-directory').boundingBox();
 await page.getByRole('button',{name:'收起课程导航',exact:true}).click();
 await rail.waitFor({state:'hidden'});
 check((await page.locator('.course-directory').boundingBox()).width>before.width,'Collapsed navigation did not release space');
 await page.reload();
 await page.getByRole('button',{name:'展开课程导航',exact:true}).click();
 await rail.waitFor({state:'visible'});
 await page.setViewportSize({width:390,height:844});
 await page.locator('.course-directory a').first().click();
 await page.locator('[data-main-observation]').first().waitFor();
 await page.locator('[data-main-observation]').first().scrollIntoViewIfNeeded();
 const gap=await page.evaluate(()=>document.querySelector('.course-subnav').getBoundingClientRect().top-document.querySelector('.lesson-tabs').getBoundingClientRect().bottom);
 check(Math.abs(gap)<1,'Gap or overlap between the two sticky toolbars');
 return {artwork:art.length,sidebarPreference:true,toolbarGap:gap};`);
 await step('Course storage isolation, migration and quota warning',`
 await page.setViewportSize({width:1440,height:900});
 await go('intro','principles','concepts');
 await page.evaluate(()=>{
  localStorage.setItem('signal-lab:answers','{"intro":1,"opamp":1}');
  localStorage.setItem('signal-lab:completed','["intro","opamp"]');
  localStorage.setItem('signal-lab:opamp-model-version','1');
  localStorage.setItem('signal-lab:records','[corrupt');
  localStorage.removeItem('signal-lab:notes');
 });
 await page.reload();
 await page.locator('.lesson-primer').waitFor();
 await page.waitForFunction(()=>localStorage.getItem('signal-lab:opamp-model-version')==='2');
 check(await page.evaluate(()=>localStorage.getItem('signal-lab:completed')==='["intro"]'&&localStorage.getItem('signal-lab:answers')==='{"intro":1}'),'legacy progress migration failed');
 check(await page.evaluate(()=>localStorage.getItem('signal-lab:records')==='[corrupt'),'invalid storage overwritten on mount');
 const openNotes=async p=>{await p.getByRole('button',{name:'我的笔记'}).click();await p.locator('#notebook').waitFor();};
 await openNotes(page);
 const other=await page.context().newPage();
 let saved;
 try{
  await page.evaluate(()=>localStorage.removeItem('signal-lab:records'));
  await other.goto(origin+'/#intro');
  await openNotes(other);
  await other.getByRole('button',{name:'保存当前实验',exact:true}).click();
  await other.waitForFunction(()=>JSON.parse(localStorage.getItem('signal-lab:records')||'[]').length===1);
  saved=await other.evaluate(()=>localStorage.getItem('signal-lab:records'));
 }finally{await other.close();}
 await page.evaluate(()=>{
  const original=Storage.prototype.setItem;
  window.writes=[];
  Storage.prototype.setItem=function(k,v){if(this===localStorage)window.writes.push(k);return original.call(this,k,v);};
 });
 await page.locator('#notebook').pressSequentially('abcdefg',{delay:25});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('signal-lab:notes')||'{}').intro==='abcdefg');
 const writes=await page.evaluate(()=>window.writes);
 check(writes.length===7&&writes.every(k=>k==='signal-lab:notes'),'unexpected writes '+writes);
 check(await page.evaluate(()=>localStorage.getItem('signal-lab:records'))===saved,'stale tab overwrote a newer experiment');
 await page.reload();await openNotes(page);
 check(await page.locator('#notebook').inputValue()==='abcdefg','notes lost on reload');
 await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
  if(k==='signal-lab:notes')throw new DOMException('quota','QuotaExceededError');
  return original.call(this,k,v);
 };});
 await page.locator('#notebook').fill('unsaved');
 await page.keyboard.press('Escape');
 await page.getByText(/浏览器存储不可用/).waitFor({timeout:4000});
 check(await page.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:notes')).intro)==='abcdefg','quota error lost last saved state');
 return {writes:writes.length,twoTabs:true,migration:true,quotaWarning:true};`);
 const backup=readProjectBackup(path.join(artifacts,'project-backup.json'));if(!backup.results?.length)throw Error('Project backup has no actual SPICE runs');report.backup={settings:Object.keys(backup.settings).length,rawRuns:backup.results.length};
 console.log('UI PASS '+report.steps.length+' scenarios; artifacts '+artifacts);fs.writeFileSync(path.join(artifacts,'ui-results.json'),JSON.stringify(report,null,2));
}catch(e){try{await command(['run-code',`async(page)=>{await page.screenshot({path:${JSON.stringify(artifacts.replaceAll('\\','/')+'/failure.png')}});return{url:page.url()};}`]);}catch{}console.error(e);process.exitCode=1;}
finally{await command(['console','warning']).then(text=>fs.writeFileSync(path.join(artifacts,'browser-console.txt'),text)).catch(()=>{});await command(['close']).catch(()=>{});}
