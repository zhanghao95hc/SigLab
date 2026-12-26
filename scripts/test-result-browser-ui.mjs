import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn,execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {projectRoot,verifyBuildManifest} from './build-manifest.mjs';
import {playwrightCliPath,uiBrowserArgs} from './ui-test-runtime.mjs';
import {schematicExample} from '../src/schematic.ts';

// A separate browser profile and server database keep the user's running lab untouched.
const artifacts=path.resolve(process.env.ARTIFACT_DIR||path.join(os.tmpdir(),'siglab-result-browser-'+Date.now()));
const relative=path.relative(projectRoot,artifacts);
if(!relative.startsWith('..')&&!path.isAbsolute(relative))throw Error('Set ARTIFACT_DIR outside the repository (the default uses the system temporary directory).');
fs.mkdirSync(artifacts,{recursive:true});
const external=process.argv.find(arg=>/^https?:\/\//.test(arg));
if(external&&(new URL(external).protocol!=='http:'||new URL(external).hostname!=='127.0.0.1'))throw Error('Use an exact http://127.0.0.1 test origin.');
const dev=process.argv.includes('--dev'),manifest=dev?null:verifyBuildManifest();
const cli=playwrightCliPath(),execute=promisify(execFile),session='result-browser-'+Date.now();
const fixture=schematicExample('rc');fixture.title='Result Browser QA · sine RC';
fixture.devices.find(d=>d.id==='V1').values={...fixture.devices.find(d=>d.id==='V1').values,wave:'SIN',dc:'.5',amplitude:'.45',frequency:'10k'};
fixture.analysis={...fixture.analysis,kind:'tran',duration:'1m',maxStep:'250n'};
fs.writeFileSync(path.join(artifacts,'sine-rc.json'),JSON.stringify(fixture));
const report={origin:'',browser:process.env.SIGNAL_LAB_UI_BROWSER||'chromium',browserPath:'Playwright CLI; Browser plugin not available',viewports:[[1600,1050],[980,820],[1500,950],[390,844]],buildId:manifest?.buildId??'development',steps:[]};
let service;
async function unusedPort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port;}
async function stopService(){if(!service||service.exitCode!==null)return;if(process.platform==='win32'){try{execFileSync('taskkill',['/pid',String(service.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'});}catch{}}else{try{process.kill(-service.pid,'SIGTERM');}catch{service.kill();}}}
async function ready(origin){for(let i=0;i<120;i++){if(service?.exitCode!==null&&service?.exitCode!==undefined)throw Error('Isolated test service exited; inspect server.log.');try{const r=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(800)});if(r.ok)return await r.json();}catch{}await new Promise(r=>setTimeout(r,250));}throw Error('Test service did not become ready.');}
async function command(args){let reply;try{reply=await execute(process.execPath,[cli,...args,'-s='+session,'--raw'],{cwd:artifacts,windowsHide:true,timeout:180000,maxBuffer:12*1024*1024});}catch(error){throw Error(error.stdout||error.stderr||error.message);}const {stdout,stderr}=reply;if(stderr)fs.appendFileSync(path.join(artifacts,'cli-stderr.log'),stderr);if(stdout.includes('### Error'))throw Error(stdout);return stdout;}
const helpers=`
const origin=${JSON.stringify(external||'')};
const check=(value,message)=>{if(!value)throw Error(message);};
const parent=page.context().pages().find(p=>p.url().includes('/#workbench'))??page;
const qa=parent.__resultBrowserQa??(parent.__resultBrowserQa={pageErrors:[],consoleErrors:[],posts:0});
const childPages=async()=>{const found=[];for(const candidate of parent.context().pages()){if(candidate===parent||candidate.isClosed())continue;try{if((await candidate.title()).includes('结果浏览器'))found.push(candidate);}catch{}}return found;};
const resultPage=async()=>{for(let i=0;i<40;i++){const children=await childPages();if(children.length)return children[0];if(await parent.getByRole('region',{name:'结果浏览器',exact:true}).isVisible())return parent;await parent.waitForTimeout(100);}throw Error('Result Browser is not visible');};
const view=async name=>parent.getByRole('navigation',{name:'工作台工具'}).getByRole('button',{name,exact:true}).click();
const tab=async name=>{await view('仿真设置');await parent.locator('.wb-tabs').getByRole('tab',{name,exact:true}).click();};
const rbTool=async name=>{const target=await resultPage();await target.getByRole('navigation',{name:'结果分析工具'}).getByRole('button',{name,exact:true}).click();return target;};
const number=text=>{const parts=text.trim().split(' '),prefix=parts.slice(1).join('')[0];return Number(parts[0])*({f:1e-15,p:1e-12,n:1e-9,'µ':1e-6,u:1e-6,m:1e-3,k:1e3,M:1e6,G:1e9,T:1e12}[prefix]??1);};
`;
async function step(name,body){
 await command(['tab-select','0']);
 const output=await command(['run-code',`async(page)=>{const artifacts=${JSON.stringify(artifacts.replaceAll('\\','/'))};${helpers}${body}}`]);
 let result;try{result=JSON.parse(output.trim());}catch{throw Error(name+': '+output.slice(0,4000));}
 report.steps.push({name,result});fs.writeFileSync(path.join(artifacts,'ui-results.json'),JSON.stringify(report,null,2));console.log('PASS '+name);
}
try{
 let origin=external;
 if(!origin){const port=await unusedPort();origin='http://127.0.0.1:'+port;service=spawn(process.execPath,['server/index.ts',...(dev?[]:['--production'])],{cwd:projectRoot,detached:process.platform!=='win32',windowsHide:true,env:{...process.env,PORT:String(port),SIGNAL_LAB_RUNTIME:path.join(artifacts,'runtime'),SIGNAL_LAB_DATA:path.join(artifacts,'data')},stdio:['ignore','pipe','pipe']});for(const stream of [service.stdout,service.stderr])stream.on('data',chunk=>fs.appendFileSync(path.join(artifacts,'server.log'),chunk));}
 const health=await ready(origin);if(manifest&&health.buildId!==manifest.buildId)throw Error('Test service differs from the verified build.');report.origin=origin;report.health=health;
 await command(['open',origin+'/#workbench',...uiBrowserArgs()]);
 await step('Configure observed signals before any solve and retain them after reload',`
 await parent.setViewportSize({width:1600,height:1050});await parent.getByRole('heading',{name:'电路工作台',exact:true}).waitFor();
 parent.on('pageerror',error=>qa.pageErrors.push(error.message));parent.on('console',message=>{if(message.type()==='error'&&!/status of 500|ERR_ABORTED/.test(message.text()))qa.consoleErrors.push(message.text());});parent.on('request',request=>{if(request.method()==='POST'&&request.url().endsWith('/api/schematic'))qa.posts++;});
 parent.context().on('page',child=>{child.on('pageerror',error=>qa.pageErrors.push(error.message));child.on('console',message=>{if(message.type()==='error'&&!/status of 500|ERR_ABORTED/.test(message.text()))qa.consoleErrors.push(message.text());});});
 check(!(await childPages()).length,'A result popup opened before requested');
 await view('仿真设置');await parent.locator('.wb-tabs').getByRole('tab',{name:/^运行历史/}).click();check(!(await childPages()).length,'Opening the run history tab unexpectedly created a result popup');await tab('观察波形');
 await view('原理图');await parent.getByRole('button',{name:'文件',exact:true}).click();await parent.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/sine-rc.json');
 qa.canvasBefore=await parent.getByRole('group',{name:'可编辑电路画布'}).getAttribute('viewBox');
 await tab('分析');const fresh=parent.getByRole('button',{name:'为当前电路新建测试',exact:true});if(await fresh.isVisible())await fresh.click();
 for(const kind of ['OP','AC','DC'])await parent.getByLabel('启用 '+kind,{exact:true}).uncheck();await parent.getByLabel('启用 TRAN',{exact:true}).check();
 await parent.getByLabel('TRAN duration',{exact:true}).fill('1m');await parent.getByLabel('TRAN maxStep',{exact:true}).fill('250n');
 await tab('观察波形');const outputs=parent.getByRole('region',{name:'观察波形设置',exact:true});
 await outputs.getByLabel('观察输出类型',{exact:true}).selectOption('voltage');await outputs.getByLabel('观察输出正端',{exact:true}).selectOption('n2');await outputs.getByLabel('观察输出负端',{exact:true}).selectOption('0');await outputs.getByLabel('观察输出表示',{exact:true}).selectOption('real');await outputs.getByRole('button',{name:'加入观察列表',exact:true}).click();await outputs.getByLabel('观察波形 1 名称',{exact:true}).fill('QA 输出电压');
 await outputs.getByLabel('观察输出类型',{exact:true}).selectOption('current');await outputs.getByLabel('观察输出正端',{exact:true}).selectOption('V1');await outputs.getByRole('button',{name:'加入观察列表',exact:true}).click();await outputs.getByLabel('观察波形 2 名称',{exact:true}).fill('QA 激励电流');
 const automatic=outputs.getByLabel('运行后打开结果浏览器',{exact:true});check(await automatic.isEnabled()&&await automatic.isChecked(),'Automatic result window is not configurable');await automatic.uncheck();check(!await automatic.isChecked(),'Automatic result window cannot be disabled');await automatic.check();check(qa.posts===0,'Configuring signals dispatched a solve');
 await parent.reload();await tab('观察波形');await parent.getByLabel('观察波形 1 名称',{exact:true}).waitFor();check(await parent.getByLabel('观察波形 1 名称',{exact:true}).inputValue()==='QA 输出电压','Output configuration was not restored');check(await parent.getByLabel('观察波形 2 名称',{exact:true}).inputValue()==='QA 激励电流','Current observation was lost');
 check(!(await childPages()).length,'Reload opened an unsolicited popup');return{outputs:2,solvesBeforeRun:qa.posts};
 `);
 await step('One run opens one real result window while the original drawing remains in the parent',`
 const opened=parent.waitForEvent('popup'),response=parent.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');
 await parent.getByRole('button',{name:'运行当前测试',exact:true}).click();const child=await opened,reply=await response;check(reply.ok(),'Real TRAN failed');qa.first=await reply.json();
 await child.getByRole('region',{name:'结果浏览器',exact:true}).waitFor();await child.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();
 check((await childPages()).length===1,'More than one result popup exists');check(child!==parent,'Result Browser stayed in the original page');check(await child.evaluate(()=>window.opener.location.origin)===new URL(parent.url()).origin,'Popup did not retain the expected origin');
 check((await child.title()).includes('结果浏览器'),'Wrong popup title');check(await child.locator('.wb-trace-legend').getByRole('button',{name:'QA 输出电压',exact:true}).isVisible(),'Configured voltage not plotted');check(await child.locator('.wb-trace-legend').getByRole('button',{name:'QA 激励电流',exact:true}).isVisible(),'Configured source current not plotted');
 check(qa.first.engine==='ngspice'&&qa.first.originalPoints>1000,'Result is not an actual solver waveform');
 qa.firstRunId=await child.locator('[data-result-run][aria-pressed=true]').getAttribute('data-result-run');
 await view('原理图');const drawing=parent.getByRole('group',{name:'可编辑电路画布'});check(await drawing.isVisible(),'Opening results hid the original circuit');check(await drawing.getAttribute('viewBox')===qa.canvasBefore,'Opening results changed the drawing camera');
 check(!await parent.getByRole('region',{name:'结果浏览器',exact:true}).isVisible(),'Popup content was duplicated in the parent');
 await child.screenshot({path:artifacts+'/result-window.png'});return{popupCount:1,points:qa.first.originalPoints,firstRunId:qa.firstRunId,parentCameraPreserved:true};
 `);
 await step('Exact cursor entry, stepping through solver rows and narrow signal search preserve measurements',`
 const child=await rbTool('Plot 波形'),rack=child.getByRole('region',{name:'多轨波形'});
 const value=rack.getByLabel('精确游标位置',{exact:true}),click=name=>rack.getByRole('button',{name,exact:true}).click();
 const metrics=()=>child.locator('[data-metric-value]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-metric-value')));
 const before=await metrics(),initial=await value.inputValue();
 const input=async text=>{await value.fill(text);await click('定位');};
 await input('250u');
 const x=Number(await value.inputValue());check(Math.abs(x-.00025)<1e-16,'Engineering position failed');
 await click('后一采样点');const next=Number(await value.inputValue());
 check(next===qa.first.rows.find(row=>row[0]>x)[0],'Expected the next raw sample');
 await click('前一采样点');
 check(Number(await value.inputValue())===qa.first.rows.filter(row=>row[0]<next).at(-1)[0],'Reverse step was not the previous sample');
 await input('10');await rack.getByRole('alert').waitFor();check(await value.getAttribute('aria-invalid')==='true','Invalid coordinate accepted');
 await input(initial);
 check(await rack.locator('[data-intersection]').count()>=4,'Missing cursor intersections');
 check(JSON.stringify(await metrics())===JSON.stringify(before),'Cursor changed measurements');
 await child.setViewportSize({width:844,height:390});
 const header=await child.locator('.rb-header').boundingBox(),actions=await child.locator('.rb-window-actions').boundingBox();
 check(header&&actions&&actions.y>=0&&actions.y+actions.height<=header.y+header.height+1,'Landscape controls clipped');
 await child.screenshot({path:artifacts+'/landscape-results.png'});
 await child.setViewportSize({width:390,height:844});
 const toggle=child.getByRole('button',{name:'结果树',exact:true});
 await child.locator('[data-compact=true].result-browser-shell').waitFor();await toggle.click();
 const search=child.getByLabel('搜索结果信号',{exact:true});await search.fill('I(V1)');
 await child.getByRole('button',{name:'I(V1)',exact:true}).waitFor();
 await search.fill('invalid-search');await child.getByText(/没有匹配的信号/).waitFor();
 await search.press('Escape');check(!await search.inputValue(),'Escape did not clear search');
 await search.press('Escape');await rack.waitFor();
 check(!await child.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Narrow search overflow');
 await child.setViewportSize({width:1320,height:880});await child.locator('[data-compact=false].result-browser-shell').waitFor();
 check(await toggle.getAttribute('aria-expanded')==='true','Closing the narrow tree hid the desktop tree');
 return {initial,next,rawSamples:true,metricsPreserved:true,signalSearch:true};
 `);
 await step('The result window resizes and changes display range independently of measurement cursors',`
 const child=await rbTool('Plot 波形'),plot=child.locator('.wb-wave-plot svg:visible').first();const before=await plot.getAttribute('viewBox');await child.setViewportSize({width:980,height:820});
 await child.waitForFunction(previous=>[...document.querySelectorAll('.wb-wave-plot svg')].find(svg=>svg.getBoundingClientRect().width>0)?.getAttribute('viewBox')!==previous,before);
 const resized=await plot.getAttribute('viewBox');await child.setViewportSize({width:1500,height:950});
 await child.getByLabel('波形显示起点',{exact:true}).fill('200u');await child.getByLabel('波形显示终点',{exact:true}).fill('1m');await child.getByRole('button',{name:'应用横轴范围',exact:true}).click();
 const start=Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue()),stop=Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue());check(Math.abs(start-200e-6)<1e-15&&Math.abs(stop-1e-3)<1e-15,'Display zoom did not apply');
 check(await child.getByRole('group',{name:'双游标控制'}).isVisible(),'A/B controls disappeared');qa.zoom=[start,stop];
 const metricsBefore=await child.locator('[data-metric-value]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-metric-value')));const cursorsBefore=await child.getByRole('group',{name:'双游标控制'}).innerText();await plot.hover();await child.mouse.wheel(0,-300);
 await child.waitForFunction(span=>Number(document.querySelector('input[aria-label="波形显示终点"]').value)-Number(document.querySelector('input[aria-label="波形显示起点"]').value)<span*.99,stop-start);
 check(JSON.stringify(await child.locator('[data-metric-value]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-metric-value'))))===JSON.stringify(metricsBefore),'Wheel zoom changed measurement values');check(await child.getByRole('group',{name:'双游标控制'}).innerText()===cursorsBefore,'Wheel zoom changed A/B positions');
 await child.getByLabel('波形显示起点',{exact:true}).fill('200u');await child.getByLabel('波形显示终点',{exact:true}).fill('1m');await child.getByRole('button',{name:'应用横轴范围',exact:true}).click();
 let box,midY;const svgWidth=Number((await plot.getAttribute('viewBox')).split(' ')[2]),pixel=fraction=>box.x+(74+fraction*(svgWidth-98))/svgWidth*box.width,showPlot=async()=>{await plot.scrollIntoViewIfNeeded();box=await plot.boundingBox();midY=box.y+box.height*.45;};await showPlot();
 await child.mouse.move(pixel(.35),midY);await child.keyboard.down('Alt');await child.mouse.down();await child.mouse.move(pixel(.45),midY,{steps:6});await child.mouse.up();await child.keyboard.up('Alt');const pannedStart=Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue()),pannedStop=Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue());check(pannedStart<start&&Math.abs(pannedStop-pannedStart-(stop-start))<1e-12,'Alt pan changed the span or did not move the waveform');check(await child.getByRole('group',{name:'双游标控制'}).innerText()===cursorsBefore,'Alt pan moved A/B cursors');
 await child.getByLabel('波形显示起点',{exact:true}).fill('200u');await child.getByLabel('波形显示终点',{exact:true}).fill('1m');await child.getByRole('button',{name:'应用横轴范围',exact:true}).click();
 const cursorA=await child.getByLabel('波形游标 A',{exact:true}).inputValue();await showPlot();await child.mouse.move(pixel(.15),midY);await child.mouse.down({button:'right'});await child.mouse.move(pixel(.8),midY,{steps:8});await child.mouse.up({button:'right'});check(Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue())-Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue())<(stop-start)*.8,'Right-button box zoom did not narrow the display');check(await child.getByLabel('波形游标 A',{exact:true}).inputValue()===cursorA,'Right-button box zoom moved the cursor');await plot.click({position:{x:pixel(.6)-box.x,y:midY-box.y}});check(await child.getByLabel('波形游标 A',{exact:true}).inputValue()!==cursorA,'First ordinary click after right-box zoom was swallowed');
 await child.getByLabel('波形显示起点',{exact:true}).fill('200u');await child.getByLabel('波形显示终点',{exact:true}).fill('1m');await child.getByRole('button',{name:'应用横轴范围',exact:true}).click();await showPlot();await plot.click({position:{x:pixel((250e-6-start)/(stop-start))-box.x,y:midY-box.y}});check(await child.getByLabel('波形游标 A',{exact:true}).inputValue()==='250','Cursor restoration failed');
 await child.getByRole('button',{name:'放大到 A–B',exact:true}).click();check(Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue())-Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue())<stop-start,'A/B did not zoom');
 await child.getByLabel('波形显示起点',{exact:true}).fill('200u');await child.getByLabel('波形显示终点',{exact:true}).fill('1m');await child.getByRole('button',{name:'应用横轴范围',exact:true}).click();return{viewBoxBefore:before,viewBoxResized:resized,displayRange:qa.zoom,wheelZoomPreservedMeasurements:true,rightBoxZoom:true,altPan:true,clickAfterBoxZoom:true};
 `);
 await step('Independent tracks retain axis settings and visibility without changing measurements',`
 const child=await rbTool('Plot 波形'),rack=child.getByRole('region',{name:'多轨波形'}),tracks=rack.locator('.track');
 const metrics=()=>child.locator('[data-metric-value]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-metric-value')));
 const before=await metrics(),click=name=>rack.getByRole('button',{name,exact:true}).click();
 check(await tracks.count()===2,'Voltage and current must use separate axes');
 await click('添加游标');await click('添加游标');check(await tracks.first().locator('.wb-cursor-marker').count()===4,'Cursor C/D did not reach plot');
 check((await rack.locator('thead').innerText()).includes('D−A'),'Missing difference table');await click('移除末尾游标');await click('移除末尾游标');
 await click('独显 QA 输出电压');check(await rack.locator('[data-wave-trace]').count()===1,'Solo left other plots active');await click('显示全部');
 await click('隐藏 QA 激励电流');const axis=tracks.first().locator('.wb-wave-plot');
 await tracks.first().locator('.track-axis summary').click();await rack.getByLabel('轨道 1 纵轴下限').fill('-2');await rack.getByLabel('轨道 1 纵轴上限').fill('2');await rack.getByLabel('轨道 1 纵轴偏移').fill('100m');await click('应用纵轴');
 check(await axis.getAttribute('data-y-min')==='-1.9'&&await axis.getAttribute('data-y-max')==='2.1','Vertical range not applied');
 await rack.locator('.rack-templates summary').click();await rack.getByLabel('布局名称').fill('RC test');await click('保存布局');
 await rack.getByLabel('波形分轨').selectOption('separate');check(await rack.locator('[data-wave-trace]').count()===2,'New mode retained hidden curves');
 await rack.getByLabel('加载波形布局').selectOption('RC test');
 check(await rack.locator('[data-wave-trace]').count()===1&&await axis.getAttribute('data-y-max')==='2.1','Saved layout not restored');
 await click('删除布局');await rack.locator('.rack-templates summary').click();await click('显示全部');
 await axis.locator('[data-axis=y]').dblclick();check(await axis.getAttribute('data-y-max')!=='2.1','Y axis reset failed');
 check(JSON.stringify(before)===JSON.stringify(await metrics()),'Changing display changed measurement values');
 return {separateUnits:true,manualAxis:true,fourCursors:true,layoutRoundTrip:true};
 `);
 await step('The independent calculator measures and saves a differential waveform',`
 const child=await rbTool('计算器'),calculator=child.getByRole('region',{name:'波形计算器',exact:true});await calculator.getByLabel('计算器表达式',{exact:true}).fill('V(n2)-V(n1)');await calculator.getByLabel('计算器测量',{exact:true}).selectOption('rms');await calculator.getByLabel('计算器窗口',{exact:true}).selectOption('ab');await calculator.getByLabel('计算器名称',{exact:true}).fill('QA 独立差分 RMS');
 const save=calculator.getByRole('button',{name:'保存表达式',exact:true});check(await save.isEnabled(),'Fresh matching data cannot save an expression');await save.click();const saved=calculator.locator('[data-calculation]').filter({hasText:'QA 独立差分 RMS'});await saved.waitFor();const value=Number(await saved.getAttribute('data-value'));check(value>.15&&value<.19,'Differential RMS is not consistent with the RC response');
 qa.savedExpressionName='QA 独立差分 RMS';await calculator.getByRole('button',{name:'新建表达式',exact:true}).click();await calculator.getByLabel('计算器表达式',{exact:true}).fill('V(n2)-V(n1)');await calculator.getByLabel('计算器测量',{exact:true}).selectOption('rms');await calculator.getByLabel('计算器窗口',{exact:true}).selectOption('ab');await calculator.getByLabel('计算器名称',{exact:true}).fill('QA 临时差分');await calculator.getByRole('button',{name:'计算并绘图',exact:true}).click();check(!await calculator.locator('[data-calculation]').filter({hasText:'QA 临时差分'}).count(),'Temporary expression was silently saved');
 qa.expression='V(n2)-V(n1)';qa.expressionName='QA 临时差分';await child.screenshot({path:artifacts+'/result-calculator.png'});await rbTool('Plot 波形');qa.zoom=[Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue()),Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue())];await rbTool('计算器');return{expression:qa.expression,rmsV:value,temporaryExpression:qa.expressionName,locatedDisplayRange:qa.zoom};
 `);
 await step('FFT and amplitude statistics use the selected raw waveform and export its distribution',`
 const child=await rbTool('FFT / 频谱');const derived=child.getByLabel('频谱分析信号',{exact:true}).locator('option').filter({hasText:qa.expressionName});await derived.waitFor({state:'attached'});qa.derivedSignalId=await derived.getAttribute('value');check(qa.derivedSignalId?.startsWith('calc:'),'An unsaved calculator curve is missing from FFT');await child.getByLabel('频谱分析信号',{exact:true}).selectOption(qa.derivedSignalId);await child.getByLabel('频谱分析范围',{exact:true}).selectOption('cursors');const spectrum=child.getByRole('region',{name:'共用 FFT 与失真分析',exact:true});await spectrum.waitFor();
 await spectrum.getByLabel(/基波频率/).fill('10k');await spectrum.getByLabel('窗函数').selectOption('hann');await spectrum.getByLabel('FFT 点数').selectOption('1024');await spectrum.getByRole('checkbox',{name:/所选区间为稳态单音/}).check();await spectrum.getByRole('img',{name:/频谱/}).first().waitFor();check((await spectrum.innerText()).includes('Δf='),'FFT metadata is missing');
 await rbTool('幅值分布');const stats=child.getByRole('region',{name:'波形统计与分布',exact:true});await stats.getByLabel('统计范围',{exact:true}).selectOption('all');await stats.getByRole('img',{name:'原始样本幅值直方图',exact:true}).waitFor();
 const count=await stats.locator('[data-statistics-bin]').evaluateAll(nodes=>nodes.reduce((sum,node)=>sum+Number(node.dataset.statisticsBin),0));check(count===qa.first.rows.length,'Statistics use decimated or unrelated points');
 const mean=number(await stats.getByText('样本均值',{exact:true}).locator('..').locator('strong').innerText());check(mean>.47&&mean<.53,'Wrong amplitude statistics source');
 const temporary=stats.getByLabel('统计曲线',{exact:true}).locator('option').filter({hasText:qa.expressionName});await temporary.waitFor({state:'attached'});check(await temporary.getAttribute('value')===qa.derivedSignalId,'Statistics lost the unsaved calculator curve');await stats.getByLabel('统计曲线',{exact:true}).selectOption(qa.derivedSignalId);const derivedCount=await stats.locator('[data-statistics-bin]').evaluateAll(nodes=>nodes.reduce((sum,node)=>sum+Number(node.dataset.statisticsBin),0));check(derivedCount===qa.first.rows.length,'Derived statistics received only a scalar metric');const derivedRms=number(await stats.getByText('样本 RMS',{exact:true}).locator('..').locator('strong').innerText());const derivedSigma=number(await stats.getByText('总体 σ',{exact:true}).locator('..').locator('strong').innerText());check(derivedRms>.15&&derivedRms<.19&&derivedSigma>.15&&derivedSigma<.19,'Derived waveform distribution has the wrong units or values');
 await stats.getByRole('tab',{name:'累计分布 CDF',exact:true}).click();await stats.getByRole('img',{name:'原始样本幅值累计分布',exact:true}).waitFor();
 const events=[parent.waitForEvent('download'),child.waitForEvent('download')];await stats.getByRole('button',{name:'导出统计与完整分布 CSV',exact:true}).click();const download=await Promise.any(events);await download.saveAs(artifacts+'/wave-statistics.csv');
 await stats.getByLabel('统计范围',{exact:true}).selectOption('window');const selectedCountText=await stats.locator('.result-stats-meta span').first().innerText();await stats.getByRole('tab',{name:'累计分布 CDF',exact:true}).click();check((await stats.innerText()).includes('不表示独立芯片样本'),'Amplitude distribution is not distinguished from Monte Carlo yield');
 await rbTool('FFT / 频谱');check(await spectrum.getByLabel('窗函数').inputValue()==='hann'&&await spectrum.getByLabel('FFT 点数').inputValue()==='1024'&&await spectrum.getByLabel(/基波频率/).inputValue()==='10k','FFT settings were reset by a tab round trip');await rbTool('幅值分布');check(await stats.getByRole('tab',{name:'累计分布 CDF',exact:true}).getAttribute('aria-selected')==='true'&&await stats.getByLabel('统计范围',{exact:true}).inputValue()==='window','Statistics settings were reset by a tab round trip');
 await child.screenshot({path:artifacts+'/result-statistics.png'});return{rawPointCount:count,meanV:mean,derivedPointCount:derivedCount,derivedRmsV:derivedRms,selectedWindow:selectedCountText,cdf:true,analysisSettingsPreserved:true,csv:download.suggestedFilename()};
 `);
 await step('Native close and reopen preserve the calculator draft and waveform view',`
 let child=await rbTool('计算器');const closed=child.waitForEvent('close');await child.close({runBeforeUnload:true});await closed;
 await view('计算器');child=await resultPage();check((await childPages()).length===1&&child!==parent,'Reopen failed to create exactly one popup');const calculator=child.getByRole('region',{name:'波形计算器',exact:true});await calculator.getByLabel('计算器表达式',{exact:true}).waitFor();check(await calculator.getByLabel('计算器表达式',{exact:true}).inputValue()===qa.expression,'Calculator draft was lost across windows');check(await calculator.getByLabel('计算器名称',{exact:true}).inputValue()===qa.expressionName,'Draft name was lost');
 await rbTool('Plot 波形');check(Math.abs(Number(await child.getByLabel('波形显示起点',{exact:true}).inputValue())-qa.zoom[0])<1e-15&&Math.abs(Number(await child.getByLabel('波形显示终点',{exact:true}).inputValue())-qa.zoom[1])<1e-15,'Closing the window reset display zoom');const geometry=()=>child.evaluate(()=>{const svg=[...document.querySelectorAll('.wb-wave-plot svg')].find(svg=>svg.getBoundingClientRect().width>0);return {viewport:innerWidth,width:svg?.getBoundingClientRect().width,viewBox:svg?.getAttribute('viewBox'),ownerDocument:svg?.ownerDocument===document};});await child.setViewportSize({width:1500,height:950});try{await child.waitForFunction(()=>{const svg=[...document.querySelectorAll('.wb-wave-plot svg')].find(svg=>svg.getBoundingClientRect().width>0);return svg&&Math.abs(svg.viewBox.baseVal.width-Math.max(260,svg.getBoundingClientRect().width))<1;},null,{timeout:5000});}catch{throw Error('Reopened large popup observer: '+JSON.stringify(await geometry()));}const beforeResize=await geometry();await child.setViewportSize({width:980,height:820});try{await child.waitForFunction(previous=>[...document.querySelectorAll('.wb-wave-plot svg')].find(svg=>svg.getBoundingClientRect().width>0)?.getAttribute('viewBox')!==previous,beforeResize.viewBox,{timeout:5000});}catch{throw Error('Reopened popup resize failed: '+JSON.stringify({before:beforeResize,after:await geometry()}));}qa.reopenedResize={before:beforeResize,after:await geometry()};await child.setViewportSize({width:1500,height:950});await rbTool('FFT / 频谱');check(await child.getByLabel('窗函数').inputValue()==='hann'&&await child.getByLabel('FFT 点数').inputValue()==='1024','Closing the window reset FFT settings');await rbTool('幅值分布');check(await child.getByRole('tab',{name:'累计分布 CDF',exact:true}).getAttribute('aria-selected')==='true','Closing the window reset CDF selection');return{draftPreserved:true,displayRange:qa.zoom,analysisSettingsPreserved:true,reopenedWindowResize:qa.reopenedResize};
 `);
 await step('History selections freeze original observations without rewriting the active test',`
 await tab('观察波形');await parent.getByLabel('观察波形 1 名称',{exact:true}).fill('QA 新输出名称');await tab('分析');for(const kind of ['OP','DC','TRAN'])await parent.getByLabel('启用 '+kind,{exact:true}).uncheck();await parent.getByLabel('启用 AC',{exact:true}).check();
 const response=parent.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await parent.getByRole('button',{name:'运行当前测试',exact:true}).click();const reply=await response;check(reply.ok(),'Real AC failed');qa.latest=await reply.json();let child=await resultPage();await child.getByText(/AC ·/).first().waitFor();check((await childPages()).length===1,'Another analysis spawned another result window');
 await child.locator('[data-result-run="'+qa.firstRunId+'"]').click();await rbTool('Plot 波形');await child.locator('.wb-trace-legend').getByRole('button',{name:'QA 输出电压',exact:true}).waitFor();check(!await child.locator('.wb-trace-legend').getByRole('button',{name:'QA 新输出名称',exact:true}).count(),'Current output names contaminated the saved run');check(!await child.getByRole('checkbox',{name:'跟随最新结果',exact:true}).isChecked(),'Selecting history did not pause following');
 await child.getByRole('button',{name:'绘制 V(n1)',exact:true}).click();await child.locator('.wb-trace-legend').getByRole('button',{name:'V(n1)',exact:true}).waitFor();
 await tab('观察波形');check(await parent.getByLabel('观察波形 1 名称',{exact:true}).inputValue()==='QA 新输出名称','Historical signal inspection overwrote the active setup');check(await parent.locator('[data-observation-id]').count()===2,'Temporary historical probe modified active outputs');
 return{historicalRun:qa.firstRunId,originalOutput:'QA 输出电压',activeOutput:'QA 新输出名称',popupCount:1};
 `);
 await step('A blocked popup offers an embedded result window and can retry a real window',`
 let child=await resultPage();const closed=child.waitForEvent('close');await child.close({runBeforeUnload:true});await closed;await parent.evaluate(()=>{window.__resultBrowserOriginalOpen=window.open;window.open=()=>null;});
 await view('Plot 波形');const embedded=parent.getByRole('region',{name:'结果浏览器',exact:true});await embedded.waitFor();check((await childPages()).length===0,'Blocked popup still left a child');await embedded.getByText(/浏览器未打开独立窗口/).waitFor();
 await parent.setViewportSize({width:390,height:844});check(!await parent.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Embedded results overflow the mobile viewport');await parent.screenshot({path:artifacts+'/blocked-popup-mobile.png'});await parent.setViewportSize({width:1600,height:1050});
 await parent.evaluate(()=>{window.open=window.__resultBrowserOriginalOpen;delete window.__resultBrowserOriginalOpen;});let opened=parent.waitForEvent('popup');await embedded.getByRole('button',{name:'独立窗口',exact:true}).click();child=await opened;await child.getByRole('region',{name:'结果浏览器',exact:true}).waitFor();check((await childPages()).length===1,'Popup retry failed');
 const embeddedClosed=child.waitForEvent('close');await child.getByRole('button',{name:'内嵌显示',exact:true}).click();await embeddedClosed;await embedded.waitFor();check(!await embedded.getByText(/浏览器未打开独立窗口/).count(),'Explicit embedding retained the obsolete popup-blocked warning');await view('计算器');await embedded.getByRole('region',{name:'波形计算器',exact:true}).waitFor();await view('Plot 波形');await embedded.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();await view('Plot 波形');await embedded.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();check(!(await childPages()).length,'Inline tool navigation created a popup');const inlineStyle=await embedded.evaluate(node=>({follow:getComputedStyle(node.querySelector('.rb-context label')).flexDirection,search:getComputedStyle(node.querySelector('.rb-search')).flexDirection}));check(inlineStyle.follow==='row'&&inlineStyle.search==='row','Parent form styles distorted the embedded Result Browser: '+JSON.stringify(inlineStyle));await parent.screenshot({path:artifacts+'/result-inline.png'});opened=parent.waitForEvent('popup');await embedded.getByRole('button',{name:'独立窗口',exact:true}).click();child=await opened;await child.getByRole('region',{name:'结果浏览器',exact:true}).waitFor();return{fallbackVisible:true,mobileWidth:390,retrySucceeded:true,repeatedInlineNavigation:true,inlineControls:inlineStyle,returnToPopup:true};
 `);
 await step('A failed rerun shows its own log and keeps the successful waveform',`
 let child=await resultPage();const latest=child.locator('[data-result-run]').filter({hasText:'AC'}).first();await latest.click();await rbTool('Plot 波形');const contextBefore=await child.locator('.rb-context>span').nth(1).innerText();
 await parent.route('**/api/schematic',route=>route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'受控结果窗口失败',log:'RESULT_BROWSER_EXPECTED_FAILURE',stage:'solve',netlist:'* FAILED_DECK_ONLY',provenance:qa.latest.provenance})}));
 await view('仿真设置');await parent.getByRole('button',{name:'运行当前测试',exact:true}).click();await child.getByRole('alert').filter({hasText:'受控结果窗口失败'}).waitFor();await rbTool('Plot 波形');await child.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();check(await child.locator('.rb-context>span').nth(1).innerText()===contextBefore,'Failure replaced the last successful result');
 await rbTool('网表与日志');await child.getByText(/RESULT_BROWSER_EXPECTED_FAILURE/).first().waitFor();check(await child.locator('.rb-raw .attempt-evidence pre').innerText()==='* FAILED_DECK_ONLY'&&!(await child.locator('.rb-raw').innerText()).includes('Signal Lab graphical schematic'),'Failure mixed with retained success deck');check((await childPages()).length===1,'Failure spawned an extra popup');await parent.unroute('**/api/schematic');await child.screenshot({path:artifacts+'/result-failure-log.png'});return{oldResultPreserved:true,newFailureLog:true,popupCount:1};
 `);
 await step('Refreshing the parent cleans up its result window and restores saved observations',`
 const child=await resultPage();await view('仿真设置');await parent.locator('.wb-tabs').getByRole('tab',{name:/^运行历史/}).click();await parent.getByText('运行历史已保存到本机。',{exact:true}).waitFor();const posts=qa.posts;
 const closed=child.waitForEvent('close',{timeout:7000});await parent.reload();await closed;await parent.getByRole('heading',{name:'电路工作台',exact:true}).waitFor();check(!(await childPages()).length,'An orphaned result window survived parent reload');
 await tab('观察波形');check(await parent.getByLabel('观察波形 1 名称',{exact:true}).inputValue()==='QA 新输出名称','Observation config did not survive reload');check(qa.posts===posts,'Reload silently reran the solver');
 await view('Plot 波形');const reopened=await resultPage();await reopened.getByRole('region',{name:'结果浏览器',exact:true}).waitFor();await rbTool('网表与日志');await reopened.locator('.rb-raw .attempt-evidence pre').filter({hasText:'FAILED_DECK_ONLY'}).waitFor();await reopened.getByText(/RESULT_BROWSER_EXPECTED_FAILURE/).first().waitFor();await reopened.locator('[data-result-run="'+qa.firstRunId+'"]').click();await rbTool('计算器');await reopened.locator('[data-calculation]').filter({hasText:'QA 独立差分 RMS'}).waitFor();check(!qa.pageErrors.length,qa.pageErrors.join(';'));check(!qa.consoleErrors.length,qa.consoleErrors.join(';'));
 await reopened.screenshot({path:artifacts+'/result-restored.png'});return{parentRefreshCleanedPopup:true,noAutomaticRerun:true,savedCalculationRestored:true,pageErrors:qa.pageErrors,consoleErrors:qa.consoleErrors};
 `);
 await step('An inaccessible popup cannot interrupt TRAN or leave a stale waveform',`
 const previous=await resultPage(),closed=previous.waitForEvent('close');
 await previous.getByRole('button',{name:'关闭结果浏览器',exact:true}).click();await closed;
 await tab('分析');await parent.getByLabel('启用 AC',{exact:true}).uncheck();await parent.getByLabel('启用 TRAN',{exact:true}).check();
 await parent.getByLabel('TRAN duration',{exact:true}).fill('500u');
 await parent.evaluate(()=>{
  window.__resultBrowserOriginalOpen=window.open;
  window.__popupAttempts=0;
  window.open=()=>{
   window.__popupAttempts++;
   return {closed:false,close(){this.closed=true;},focus(){},get document(){throw new DOMException('Popup document unavailable','SecurityError');}};
  };
 });
 const posts=qa.posts,response=parent.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST',{timeout:10000});
 await parent.getByRole('button',{name:'运行当前测试',exact:true}).click();
 const reply=await response;check(reply.ok(),'Popup error interrupted the solver');
 const result=await reply.json();
 check(result.engine==='ngspice'&&result.analysis.kind==='tran'&&result.originalPoints>1000&&result.originalPoints!==qa.first.originalPoints,'Missing fresh TRAN data');
 const inline=parent.locator('.wb-result-inline:visible');
 await inline.locator('.rb-notice[role=status]').waitFor();
 await inline.locator('.rb-context').getByText('TRAN · '+result.originalPoints+' 原始点',{exact:false}).waitFor();
 await inline.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();
 const attempts=await parent.evaluate(()=>{
  window.open=window.__resultBrowserOriginalOpen;delete window.__resultBrowserOriginalOpen;
  const count=window.__popupAttempts;delete window.__popupAttempts;return count;
 });
 check(attempts===1,'One run attempted to open '+attempts+' popups');
 qa.fallbackRun=await inline.locator('[data-result-run][aria-pressed=true]').getAttribute('data-result-run');
 check(qa.fallbackRun&&qa.fallbackRun!==qa.firstRunId&&qa.posts===posts+1,'Fallback did not show a single new run');
 return {points:result.originalPoints,runId:qa.fallbackRun,attempts};
 `);
 await step('A popup reload restores TRAN and losing its document moves the same waveform inline',`
 const posts=qa.posts,inline=parent.locator('.wb-result-inline:visible'),opened=parent.waitForEvent('popup');
 await inline.getByRole('button',{name:'独立窗口',exact:true}).click();
 const child=await opened,trace=child.locator('.wb-wave-plot:visible [data-wave-trace]').first();
 await trace.waitFor();
 const url=new URL(child.url());
 check(url.protocol==='http:'&&url.origin===new URL(parent.url()).origin,'Expected a same-origin HTTP result page, got '+url.href);
 check(!await inline.count(),'Retry duplicated the waveform in the parent');
 await child.reload();await trace.waitFor();
 check(await child.locator('[data-result-run][aria-pressed=true]').getAttribute('data-result-run')===qa.fallbackRun,'Popup reload switched runs');
 // Simulate a host replacing the child body after window.open has succeeded.
 await child.evaluate(()=>{document.body.replaceWith(document.createElement('body'));});
 await inline.locator('.rb-notice[role=status]').waitFor();
 await inline.locator('.wb-wave-plot:visible [data-wave-trace]').first().waitFor();
 check(await inline.locator('[data-result-run][aria-pressed=true]').getAttribute('data-result-run')===qa.fallbackRun,'Lost popup switched runs');
 check(posts===qa.posts,'Moving the result triggered another solve');
 check(!qa.pageErrors.length,qa.pageErrors.join(';'));check(!qa.consoleErrors.length,qa.consoleErrors.join(';'));
 return {runId:qa.fallbackRun,reusedResult:true,reloadRestored:true,popupPath:url.pathname};
 `);
 console.log('RESULT BROWSER UI PASS '+report.steps.length+' scenarios; '+artifacts);
}catch(error){
 report.failure=String(error?.stack||error);console.error(error);process.exitCode=1;
 try{await command(['tab-select','0']);const output=await command(['run-code',`async(page)=>{const results=[];for(const [index,target]of page.context().pages().entries()){if(target.isClosed())continue;try{await target.screenshot({path:${JSON.stringify(artifacts.replaceAll('\\','/'))}+'/failure-'+index+'.png'});results.push({url:target.url(),title:await target.title(),text:(await target.locator('body').innerText()).slice(0,8000)});}catch(error){results.push({error:String(error)});}}return results;}`]);fs.writeFileSync(path.join(artifacts,'failure-state.json'),output);}catch{}
}finally{
 fs.writeFileSync(path.join(artifacts,'ui-results.json'),JSON.stringify(report,null,2));
 try{await command(['console','warning']).then(value=>fs.writeFileSync(path.join(artifacts,'browser-console.txt'),value));}catch{}
 try{await command(['close']);}catch{}await stopService();
}
