import { playwrightCliPath, uiBrowserArgs, prepareLegacyWorkbenchCode } from './ui-test-runtime.mjs';
// Exercises the actual packaged/local application and ngspice, using the installed CLI.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {defaultExperiment} from '../src/workbenchExperiment.ts';
import {defaultOutput} from '../src/workbenchWaveforms.ts';
import {compileSchematic,schematicExample} from '../src/schematic.ts';
const execute=promisify(execFile),origin=process.argv[2]||'http://127.0.0.1:5184';
if(new URL(origin).hostname!=='127.0.0.1')throw Error('Use exact localhost.');
const cli = playwrightCliPath();
const artifacts=path.resolve(process.env.ARTIFACT_DIR||path.join(os.tmpdir(),'environment-qa-'+Date.now())),session='environment-'+Date.now();
fs.mkdirSync(artifacts,{recursive:true});
fs.writeFileSync(path.join(artifacts,'invalid-testbench.json'),JSON.stringify({format:'signal-lab-testbench',version:99}));
const conflict=schematicExample('mos'),clash=structuredClone(conflict.devices.find(d=>d.id==='VDD'));clash.id='CLASH';clash.values.dc='2';conflict.devices.push(clash);conflict.analysis.kind='op';conflict.wires.push({id:'clash_p',a:{device:'CLASH',pin:'p'},b:{device:'VDD',pin:'p'}},{id:'clash_n',a:{device:'CLASH',pin:'n'},b:{device:'G1',pin:'p'}});fs.writeFileSync(path.join(artifacts,'conflict.json'),JSON.stringify(conflict));
const openRc=schematicExample('rc');openRc.wires.shift();
fs.writeFileSync(path.join(artifacts,'open-rc.json'),JSON.stringify(openRc));
const rc=schematicExample('rc'),rcSetup=defaultExperiment(rc);
rcSetup.name='RC transient';rcSetup.outputs=[{...defaultOutput(compileSchematic(rc).pinNodes['C1:p']),label:'RC end voltage',display:'real'}];
fs.writeFileSync(path.join(artifacts,'rc-pvt.json'),JSON.stringify({format:'signal-lab-testbench',version:1,graph:rc,setup:rcSetup}));
const command=async (args,timeout=120000)=>(await execute(process.execPath,[cli,...args,'-s='+session,'--raw'],{cwd:artifacts,windowsHide:true,timeout,maxBuffer:8*1024*1024})).stdout;
const report={origin,steps:[]};
async function step(name,body,timeout=120000){
 if(process.env.WORKBENCH_UI_FOCUS==='views'&&!name.startsWith('Workbench views '))return;
 if(process.env.WORKBENCH_UI_FOCUS==='append'&&!name.startsWith('Adaptive '))return;
 if(process.env.WORKBENCH_UI_FOCUS==='joint'&&!name.startsWith('Joint '))return;
 if(process.env.WORKBENCH_UI_FOCUS==='batchcalc'&&!name.startsWith('Batch expressions '))return;
 if(process.env.WORKBENCH_UI_FOCUS==='calculator'&&!name.startsWith('Calculator '))return;
 if(process.env.WORKBENCH_UI_FOCUS==='pvt'&&!name.startsWith('PVT '))return;
 const output=await command(['run-code',`async(page)=>{const artifacts=${JSON.stringify(artifacts.replaceAll('\\','/'))};const check=(v,m)=>{if(!v)throw Error(m);};const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-v1')));const setup=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-experiment-v1')));const view=async name=>page.getByRole('navigation',{name:'工作台工具'}).getByRole('button',{name,exact:true}).click();const tab=async name=>{await view('仿真设置');await page.locator('.wb-tabs').getByRole('tab',{name,exact:true}).click();};const library=async()=>{await view('原理图');if(!await page.locator('#workbench-library').isVisible())await page.getByRole('button',{name:'器件库',exact:true}).click();};const outputs=async()=>{await view('Plot 波形');if(!await page.locator('#workbench-output-editor').isVisible())await page.getByRole('button',{name:/展开输出配置/}).click();};const waitQueue=async n=>{await page.getByRole('button',{name:'运行启用分析',exact:true}).waitFor({state:'visible'});await page.waitForFunction(n=>document.querySelectorAll('.wb-queue-grid [data-status="完成"]').length===n,n);};${body}}`],timeout);
 let result;try{result=JSON.parse(output.trim());}catch{throw Error(name+': '+output.slice(0,5000));}
 report.steps.push({name,result});fs.writeFileSync(path.join(artifacts,'ui-results.json'),JSON.stringify(report,null,2));console.log('PASS '+name);
}
try{
 await command(['open',origin+'/#workbench',...uiBrowserArgs()]);
 await command(['run-code',prepareLegacyWorkbenchCode]);
 await step('Separate enabled analyses run real OP AC TRAN jobs',`
 page.environmentErrors=[];page.on('pageerror',e=>page.environmentErrors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/NaN|Expected length/.test(m.text()))page.environmentErrors.push(m.text());});await page.setViewportSize({width:1600,height:1050});await page.getByRole('heading',{name:'电路工作台',exact:true}).waitFor();await library();await page.getByRole('button',{name:'RC 低通 / 阶跃',exact:true}).click();await view('仿真设置');
 if(await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).count())await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).click();
 check(await page.locator('.wb-tool-views button').count()===5,'Workflow anchors missing');await tab('分析');for(const kind of ['OP','AC','TRAN'])await page.getByLabel('启用 '+kind,{exact:true}).check();await page.getByLabel('启用 DC',{exact:true}).uncheck();await page.getByLabel('AC start',{exact:true}).fill('1');await page.getByLabel('AC stop',{exact:true}).fill('1meg');
 const replies=[];const capture=r=>{if(r.url().endsWith('/api/schematic')&&r.request().method()==='POST')replies.push(r.json());};page.on('response',capture);await page.getByRole('button',{name:'运行启用分析',exact:true}).click();await waitQueue(3);page.off('response',capture);
 const results=await Promise.all(replies);check(results.length===3&&results.every(r=>r.engine==='ngspice'&&r.branchCurrents?.rows.length),'Actual results/current data missing');check(results.map(r=>r.analysis.kind).sort().join(',')==='ac,op,tran','Analysis order/configuration lost');check(results.every(r=>r.log.includes('No. of Data Rows')),'Raw engine logs missing');return{analyses:results.map(r=>r.analysis.kind),points:results.map(r=>r.originalPoints)};`);
 await step('Design variable bindings apply nominal values with undo',`
 await tab('设计变量');await page.getByRole('button',{name:'添加设计变量',exact:true}).click();await page.getByLabel('变量 1 名称',{exact:true}).fill('Rload');await page.getByLabel('变量 1 值',{exact:true}).fill('2k');await page.getByLabel('变量 1 参数绑定',{exact:true}).selectOption('R1.value');await page.getByRole('button',{name:'应用标称变量到原理图',exact:true}).click();check((await saved()).devices.find(d=>d.id==='R1').values.value==='2000','Nominal binding not applied');await view('原理图');await page.getByRole('button',{name:'撤销',exact:true}).click();await view('仿真设置');check((await saved()).devices.find(d=>d.id==='R1').values.value!=='2000','Apply not undoable');await page.getByLabel('变量 1 值',{exact:true}).fill('10k');await page.getByRole('button',{name:'应用标称变量到原理图',exact:true}).click();check((await saved()).devices.find(d=>d.id==='R1').values.value==='10000','Nominal restore failed');return{binding:'R1.value',undo:true};`);
 await step('Complex gain goals current and phase produce separate unit panels',`
 await view('仿真设置');await page.locator('.wb-tabs').getByRole('tab',{name:/^运行历史/}).click();await page.locator('.wb-history-row').filter({hasText:'AC · 标称'}).getByRole('button',{name:'查看快照',exact:true}).click();
 await outputs();const currentOutputs=page.getByRole('button',{name:'返回当前输出配置',exact:true});if(await currentOutputs.isVisible())await currentOutputs.click();
 await outputs();await page.getByLabel('新增输出类型',{exact:true}).selectOption('gain');await page.getByLabel('新增输出正端',{exact:true}).selectOption('n2');await page.getByLabel('新增增益参考',{exact:true}).selectOption('n1');await page.getByLabel('新增输出表示',{exact:true}).selectOption('db');await page.getByRole('button',{name:'添加输出',exact:true}).click();await page.getByLabel('输出 1 下限',{exact:true}).fill('15k');await page.getByLabel('输出 1 上限',{exact:true}).fill('17k');
 await page.getByLabel('新增输出类型',{exact:true}).selectOption('current');await page.getByLabel('新增输出正端',{exact:true}).selectOption('V1');await page.getByLabel('新增输出表示',{exact:true}).selectOption('mag');await page.getByRole('button',{name:'添加输出',exact:true}).click();
 await outputs();await page.getByLabel('新增输出类型',{exact:true}).selectOption('gain');await page.getByLabel('新增输出正端',{exact:true}).selectOption('n2');await page.getByLabel('新增增益参考',{exact:true}).selectOption('n1');await page.getByLabel('新增输出表示',{exact:true}).selectOption('phase');await page.getByRole('button',{name:'添加输出',exact:true}).click();
 check(await page.locator('[data-output-status="pass"]').count()===1,'RC 15.9kHz goal not passing');check(await page.locator('.wb-wave-plot').count()===3,'Units were overlaid on one incompatible axis');await view('Plot 波形');await page.screenshot({path:artifacts+'/outputs-desktop.png'});return{metrics:await page.getByLabel('输出测量与目标判定').innerText(),panels:3};`);
 await step('Dual cursors range checks and raw CSV preserve samples',`
 const before=await page.getByLabel('游标横轴差值',{exact:true}).innerText();await page.getByLabel('波形游标 A',{exact:true}).fill('300');await page.getByLabel('波形游标 B',{exact:true}).fill('600');check((await page.getByLabel('游标横轴差值',{exact:true}).innerText())!==before,'Cursor did not move');await page.getByRole('button',{name:'放大到 A–B',exact:true}).click();check((await page.getByLabel('波形显示起点',{exact:true}).inputValue())!=='1','Zoom did not change domain');await page.getByLabel('波形显示起点',{exact:true}).fill('-1');await page.getByRole('button',{name:'应用横轴范围',exact:true}).click();await page.locator('.wb-waveforms [role=status]').getByText(/范围应位于/).waitFor();await page.getByRole('button',{name:'复位横轴',exact:true}).click();
 for(const [label,file] of [['导出输出完整 CSV','outputs.csv'],['导出源电流原始 CSV','currents.csv']]){const pending=page.waitForEvent('download');await page.getByRole('button',{name:label,exact:true}).click();await(await pending).saveAs(artifacts+'/'+file);}return{dualCursors:true,invalidRangeBlocked:true,csv:true};`);
 await step('Parameter sweep independently solves points and freezes goal summaries',`
 await tab('分析');await page.getByLabel('启用 OP',{exact:true}).uncheck();await page.getByLabel('启用 TRAN',{exact:true}).uncheck();await tab('参数扫描');await page.getByLabel('启用参数扫描',{exact:true}).check();await page.getByLabel('扫描对象',{exact:true}).selectOption('Rload');await page.getByLabel('扫描值列表',{exact:true}).fill('1k,10k,100k');
 const accepted=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'运行启用分析',exact:true}).click();const first=await(await accepted).json();
 await page.locator('.wb-sweep-results .wb-batch-actions').getByText('已结束',{exact:true}).waitFor();
 const runs=await(await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+first.id+'/runs')).json();
 const resistances=runs.map(r=>Number(r.result.snapshot.devices.find(d=>d.id==='R1').values.value)).sort((a,b)=>a-b);
 check(resistances.join(',')==='1000,10000,100000','Scan points not independent');check((await saved()).devices.find(d=>d.id==='R1').values.value==='10000','Last point silently overwrote nominal');
 check(await page.locator('.wb-sweep-results [data-sweep-job]').count()===3,'All-point summary missing');const pending=page.waitForEvent('download');await page.getByRole('button',{name:'导出扫描结果 CSV',exact:true}).click();await(await pending).saveAs(artifacts+'/sweep.csv');await page.getByRole('tab',{name:/运行历史 · [6-8]/}).waitFor();await page.locator('[data-sweep-job="2-ac"]').getByRole('button',{name:/原始波形/}).click();await page.getByLabel('叠加同类历史曲线族',{exact:true}).check();await page.waitForFunction(()=>document.querySelectorAll('[data-wave-trace^="ref-"]').length>=6);check((await page.locator('.wb-result-context').filter({hasText:'原始点'}).innerText()).includes('历史电路快照'),'Scan snapshot not marked historical');await view('Plot 波形');await page.screenshot({path:artifacts+'/curve-family.png'});return{resistances,summaryPoints:3};`);
 await step('History restores individual snapshots and comparison',`
 await view('仿真设置');await page.locator('.wb-tabs').getByRole('tab',{name:/^运行历史/}).click();const middle=page.locator('.wb-history-row').filter({has:page.getByText('AC · Rload=10000',{exact:true})});await middle.getByRole('button',{name:'查看快照',exact:true}).click();check(await page.locator('[data-output-status="pass"]').count()===1,'Middle-point goal not restored');const low=page.locator('.wb-history-row').filter({has:page.getByText('AC · Rload=1000',{exact:true})});await view('仿真设置');await low.getByRole('button',{name:'设为对照',exact:true}).click();await view('Plot 波形');await page.getByLabel('叠加同类历史曲线族',{exact:true}).uncheck();check(await page.locator('[data-wave-trace^="ref-"]').count()===3,'Single comparison missing');await view('结果与日志');check((await page.locator('.spice-log').innerText()).includes('stdout'),'Selected snapshot log missing');return{snapshotGoal:true,comparison:true};`);
 await step('Named testbench export import and reload persist the exact configuration',`
 await tab('测试工程');await page.getByLabel('测试名称',{exact:true}).fill('RC 带宽实验');await page.getByRole('button',{name:'保存命名配置',exact:true}).click();const before=await setup(),pending=page.waitForEvent('download');await page.getByRole('button',{name:'导出测试工程',exact:true}).click();await(await pending).saveAs(artifacts+'/testbench.json');await page.getByLabel('测试工程文件',{exact:true}).setInputFiles(artifacts+'/invalid-testbench.json');await page.locator('.wb-simulation [role=status]').filter({hasText:'导入失败'}).waitFor();check(JSON.stringify(await setup())===JSON.stringify(before),'Rejected import changed setup');await page.getByLabel('测试名称',{exact:true}).fill('temporary');await page.getByLabel('测试工程文件',{exact:true}).setInputFiles(artifacts+'/testbench.json');await page.locator('.wb-simulation [role=status]').filter({hasText:'已载入电路'}).waitFor();await page.reload();await view('仿真设置');await page.getByRole('heading',{name:'仿真控制台',exact:true}).waitFor();check((await setup()).name==='RC 带宽实验','Setup lost on reload');await tab('测试工程');check(await page.locator('.wb-preset').count()===1,'Named preset lost');return{pairedImport:true,presetPersists:true};`);
 await step('Changed topology blocks reused outputs and scans until explicitly adopted',`
 await library();await page.getByRole('button',{name:'MOS 共源放大器',exact:true}).click();await view('仿真设置');check(await page.getByRole('button',{name:'运行启用分析',exact:true}).isDisabled(),'Old setup allowed on new topology');await outputs();check(await page.getByRole('button',{name:'添加输出',exact:true}).isDisabled(),'Old output editing not paused');check(await page.getByLabel('输出 1 名称',{exact:true}).inputValue()!=='V(n2)/V(n1)','Old alias silently rebound');await view('仿真设置');await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).click();check(!await page.getByRole('button',{name:'运行启用分析',exact:true}).isDisabled(),'New setup not adopted');check((await setup()).outputs.length===0&&(await setup()).variables.length===0,'New test retained unrelated settings');return{topologyGuard:true};`);
 await step('Real temperature sweep produces different MOS operating points',`
 await tab('分析');await page.getByLabel('启用 AC',{exact:true}).uncheck();await page.getByLabel('启用 OP',{exact:true}).check();await tab('参数扫描');await page.getByLabel('启用参数扫描',{exact:true}).check();await page.getByLabel('扫描对象',{exact:true}).selectOption('temperature');await page.getByLabel('扫描值列表',{exact:true}).fill('-40,27,85');
 const accepted=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');await page.getByRole('button',{name:'运行启用分析',exact:true}).click();const first=await(await accepted).json();
 await page.locator('.wb-sweep-results .wb-batch-actions').getByText('已结束',{exact:true}).waitFor();
 const data=(await(await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+first.id+'/runs')).json()).map(run=>run.result);
 check(data.map(r=>r.snapshot.temperatureC).sort((a,b)=>a-b).join(',')==='-40,27,85','Actual temperature missing');const gm=data.map(r=>r.mosOperatingPoints[0].values.gm);check(new Set(gm).size===3,'Temperature did not affect MOS');check(data.every(r=>r.netlist.includes('.temp '+r.snapshot.temperatureC)),'Temperature not written to netlist');return{temperatures:data.map(r=>r.snapshot.temperatureC),gm};`);
 await step('Invalid variables fail before scheduling and leave circuit intact',`
 await tab('设计变量');await page.getByRole('button',{name:'添加设计变量',exact:true}).click();await page.getByLabel('变量 1 名称',{exact:true}).fill('fingers');await page.getByLabel('变量 1 值',{exact:true}).fill('2.5');await page.getByLabel('变量 1 参数绑定',{exact:true}).selectOption('MN1.nf');const before=JSON.stringify(await saved());const reject=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');await page.getByRole('button',{name:'运行启用分析',exact:true}).click();check((await reject).status()===400,'Invalid managed batch was accepted');await page.locator('.wb-simulation [role=status]').getByText(/整数/).waitFor();check(JSON.stringify(await saved())===before,'Invalid job mutated circuit');await page.getByRole('button',{name:'删除变量 1',exact:true}).click();return{accepted:false,atomic:true};`);
 await step('Stop finishes dispatched parallel solves and skips the rest',`
 await tab('参数扫描');await page.getByLabel('扫描值列表',{exact:true}).fill('-40,-30,-20,-10,0,10,20,27,40,60,75,85');await page.getByLabel('并行任务数',{exact:true}).selectOption('1');
 let id;const intercept=async route=>{const response=await route.fetch();id=(await response.json()).id;await page.request.post(new URL(page.url()).origin+'/api/workbench/batches/'+id+'/stop',{data:{}});await route.fulfill({response});};await page.route('**/api/workbench/batches',intercept);
 await page.getByRole('button',{name:'运行启用分析',exact:true}).click();await page.locator('.wb-sweep-results .wb-batch-actions').getByText('已停止',{exact:true}).waitFor();await page.unroute('**/api/workbench/batches',intercept);
 const stopped=await(await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+id)).json();check(stopped.done>=1&&stopped.unfinished>=1,'Stop sent every point');
 await page.getByRole('button',{name:/^补跑未完成项/}).click();await page.locator('.wb-sweep-results .wb-batch-actions').getByText('已结束',{exact:true}).waitFor();
 const complete=await(await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+id)).json();check(complete.done===12&&complete.attempt===2,'Resume incomplete');check(stopped.report.rows.filter(r=>r.state==='done').every(r=>complete.report.rows.find(x=>x.jobId===r.jobId).runId===r.runId),'Completed sweep point reran');
 return{realSolvesFinished:stopped.done,resumed:stopped.unfinished};`);
 await step('Schematic output probing leaves all connections unchanged',`
 const before=JSON.stringify(await saved());await view('原理图');await page.getByRole('button',{name:'添加电压探针',exact:true}).click();await page.locator('[data-pin="MN1:d"]').click();check((await setup()).outputs.length===1,'Pin probe did not add an output');check(JSON.stringify(await saved())===before,'Probe changed electrical circuit');await page.getByRole('button',{name:'选择 / 拖动',exact:true}).click();return{pinOutput:true,noCircuitMutation:true};`);
 await step('Failed queued solver preserves previous data and recovers on the next test',`
 await view('原理图');await page.getByRole('button',{name:'文件',exact:true}).click();await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/conflict.json');await view('仿真设置');await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).click();const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await page.getByRole('button',{name:'运行启用分析',exact:true}).click();const response=await pending;check(!response.ok(),'Conflicting ideal sources unexpectedly solved');await page.waitForFunction(()=>document.querySelectorAll('.wb-queue-grid [data-status="失败"]').length===1);await page.getByRole('button',{name:'运行启用分析',exact:true}).waitFor();await view('结果与日志');check((await page.locator('.spice-log').innerText()).includes('stdout'),'Failed queue lost engine diagnostics');check(await page.locator('.sch-op-table').count()===1,'Failed solve discarded old successful result');await library();await page.getByRole('button',{name:'MOS 共源放大器',exact:true}).click();await view('仿真设置');await view('仿真设置');await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).click();await page.getByRole('button',{name:'运行启用分析',exact:true}).click();await waitQueue(1);await view('结果与日志');check(!await page.locator('.sch-results [role=alert]').count(),'Successful retry retained failure banner');return{failedLog:true,oldDataPreserved:true,recovery:true};`);
 await step('Mobile panels tables and controls stay inside the viewport',`
 await page.setViewportSize({width:390,height:844});await view('仿真设置');await page.screenshot({path:artifacts+'/simulation-mobile.png'});check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile whole-page overflow in configuration');await view('Plot 波形');check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile whole-page overflow in outputs');await page.screenshot({path:artifacts+'/outputs-mobile.png'});check(!page.environmentErrors.length,'Rendering error: '+page.environmentErrors.join(' / '));return{viewport:'390x844',noPageOverflow:true,renderErrors:page.environmentErrors};`);
 await step('Two-ended canvas probe and saved specifications preserve polarity and the original verdict',`
 await page.setViewportSize({width:1480,height:960});await library();await page.getByRole('button',{name:'RC 低通 / 阶跃',exact:true}).click();await view('仿真设置');
 await view('仿真设置');await page.getByRole('button',{name:'为当前电路新建测试',exact:true}).click();
 const before=JSON.stringify(await saved());await view('原理图');await page.getByRole('button',{name:'差分探针',exact:true}).click();
 await page.locator('[data-pin="R1:p"]').click();await page.locator('[data-pin="C1:p"]').click();
 check((await setup()).outputs.length===0,'Same-net pair was accepted');await page.locator('[data-pin="R1:n"]').click();
 const output=(await setup()).outputs[0];check(output.positive==='n2'&&output.negative==='n1','Wrong probe polarity');
 check(JSON.stringify(await saved())===before,'Probe mutated schematic');
 for(const upper of ['-0.1','0']){await tab('观察波形');const detail=page.locator('.wb-observation-item').first().locator('details.wb-observation-detail');if(!await detail.evaluate(el=>el.open))await detail.locator('summary').click();await page.getByLabel('观察波形 1 上限',{exact:true}).fill(upper);await view('仿真设置');const completed=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await page.getByRole('button',{name:'运行启用分析',exact:true}).click();check((await completed).ok(),'RC solve failed');await waitQueue(1);}
 await tab('规格对照');const row=page.locator('.wb-spec-sheet tbody tr').filter({hasText:output.label});
 await row.locator('[data-spec-status="pass"]').waitFor();await row.locator('[data-spec-status="fail"]').waitFor();
 const column=page.locator('.wb-spec-sheet thead th').nth(2);await column.getByRole('button',{name:'查看快照'}).click();
 check(await page.getByLabel('输出 1 上限',{exact:true}).isDisabled(),'Snapshot should be frozen');
 check(await page.getByLabel('输出 1 上限',{exact:true}).inputValue()==='-0.1'&&(await setup()).outputs[0].upper==='0','Historical goal overwrote current setup');
 await page.getByRole('button',{name:'定位原理图 '+output.label,exact:true}).click();
 check(await page.locator('.sch-wire[data-probe-side="positive"]').count()===1&&await page.locator('.sch-wire[data-probe-side="negative"]').count()===1,'Both schematic nets must be marked');
 await page.locator('.sch-canvas').focus();await page.keyboard.press('Escape');check(!await page.locator('[data-probe-side]').count(),'ESC left probe marks');
 await view('Plot 波形');await page.getByRole('button',{name:'返回当前输出配置',exact:true}).click();return{polarity:output.label,frozenThresholds:['-0.1','0']};`);
 await step('A compiler marker finds the exact disconnected pin on the canvas',`
 await view('原理图');await page.getByRole('button',{name:'文件',exact:true}).click();await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/open-rc.json');
 const nav=page.locator('.sch-navigator');await nav.locator(':scope > summary').click();await nav.getByRole('button',{name:/检查标记/}).click();
 await page.getByRole('button',{name:'定位 R1:n',exact:true}).click();check(await page.locator('[data-check-pin="R1:n"]').count()===1&&await page.locator('[data-pin="R1:n"][data-located=true]').count()===1,'Wrong diagnostic pin');
 await nav.locator(':scope > summary').click();await page.waitForFunction(()=>!document.querySelector('[data-check-pin]'));
 return{pin:'R1:n',markerCleared:true};`);
 if(!process.env.WORKBENCH_UI_FOCUS){const csv=fs.readFileSync(path.join(artifacts,'sweep.csv'),'utf8');if(csv.trim().split('\n').length!==10)throw Error('Sweep CSV omitted outputs/points');if(!csv.includes('"15000"')&&!csv.includes('"15k"'))throw Error('Sweep CSV lost goal bounds');}
 await step('PVT matrix compares all folded conditions and reopens the exact worst run after refresh', `
 await page.setViewportSize({width:1500,height:960});await tab('PVT 条件矩阵');
 const panel=page.getByRole('region',{name:'多测试台 PVT 条件矩阵'});
 await panel.getByRole('button',{name:'载入折叠运放示例'}).click();await panel.getByLabel('矩阵名称').fill('PVT QA folded');
 const created=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
 await panel.getByRole('button',{name:'运行 PVT 矩阵'}).click();
 const batch=await (await created).json();check(batch.total===81,'Default matrix dimensions');
 await page.reload();await tab('PVT 条件矩阵');
 await panel.getByLabel('归档矩阵').selectOption(batch.id);
 // This matrix runs 81 real analyses, potentially one at a time on a busy host.
 await page.waitForFunction(()=>document.querySelector('.pvt-results .wb-batch-actions')?.textContent.includes('已结束'),{},{timeout:180000});
 const remote=(await (await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+batch.id)).json()).report;
 check(remote.rows.length===81&&remote.rows.every(row=>row.state==='done'),'Expected 81 solved PVT runs');
 const cells=panel.getByRole('table',{name:'PVT 条件对比'});check(await cells.locator('tbody tr').count()===27,'Missing conditions');
 const worst=[];
 for(let i=0;i<3;i++){
  const rows=remote.rows.filter(r=>r.bench===i&&r.state==='done');
  const score=v=>i===0?-v:i===2?Math.abs(v):v;const row=rows.reduce((a,b)=>score(b.value)>score(a.value)?b:a);
  const expected=await (await page.request.get(new URL(page.url()).origin+'/api/workbench/batches/'+batch.id+'/runs/'+row.runId)).json();
  const evidence=panel.getByRole('region',{name:'条件点归档'});await panel.locator('.pvt-worst button').nth(i).click();
  await evidence.getByText(new RegExp(row.runId)).waitFor();
  check(await evidence.locator('.plot-wrap svg').count()>0,'Missing archived plot');
  await evidence.getByRole('button',{name:'网表',exact:true}).click();check(await evidence.locator('pre').textContent()===expected[0].result.netlist,'Crossed netlists');
  await evidence.getByRole('button',{name:'日志',exact:true}).click();check(await evidence.locator('pre').textContent()===expected[0].result.log,'Crossed logs');
  worst.push({test:remote.tests[i].name,condition:remote.conditions[row.condition],value:row.value});
 }
 await panel.locator('.pvt-worst button').first().click();await panel.locator('.plot-wrap svg').first().waitFor();await panel.locator('.pvt-table').scrollIntoViewIfNeeded();
 await page.screenshot({path:artifacts+'/pvt-conditions.png'});return{tests:remote.tests.length,conditions:27,worst,valid:remote.rows.filter(r=>r.state==='done').length};
 `,210000);
 await step('PVT matrix combines a user transient testbench and folded fixtures with separate supply sources', `
 await tab('测试工程');await page.getByLabel('测试工程文件',{exact:true}).setInputFiles(artifacts+'/rc-pvt.json');await page.locator('.wb-test-name input').first().waitFor();
 await tab('PVT 条件矩阵');const panel=page.getByRole('region',{name:'多测试台 PVT 条件矩阵'});
 await panel.getByRole('button',{name:'载入折叠运放示例'}).click();await panel.getByLabel('测试类型').selectOption('configured');await panel.getByRole('button',{name:'加入测试台'}).click();
 const test=panel.locator('.pvt-test').filter({hasText:'RC end voltage'});await test.locator('summary').click();await test.getByLabel('最差点方向').selectOption('max');
 await panel.getByLabel('SS',{exact:true}).uncheck();await panel.getByLabel('FF',{exact:true}).uncheck();
 await panel.getByLabel('电源电压 / V').fill('3, 3.3');await panel.getByLabel('温度 / °C').fill('27');
 const started=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
 await panel.getByRole('button',{name:'运行 PVT 矩阵'}).click();const b=await(await started).json();check(b.total===8,'Expected four testbenches and two conditions');
 await panel.getByLabel('归档矩阵').selectOption(b.id);await page.waitForFunction(()=>document.querySelector('.pvt-results .wb-batch-actions')?.textContent.includes('8 / 8'));
 const worst=panel.locator('.pvt-worst button').filter({hasText:'RC end voltage'});check((await worst.innerText()).includes('3.3 V'),'Unexpected user transient worst point');
 await worst.click();const evidence=panel.getByRole('region',{name:'条件点归档'});await evidence.getByText('时间 / s',{exact:true}).waitFor();
 await evidence.getByRole('button',{name:'网表',exact:true}).click();check((await evidence.locator('pre').innerText()).includes('V_V1'),'Expected RC supply in original deck');
 return{conditions:2,independentTestbenches:4,customWorst:3.3};
 `);
 await step('Calculator run RC pick curves save and reopen the measurement',`
 await view('计算器');const panel=page.getByRole('region',{name:'波形计算器',exact:true});
 const openExamples=async()=>{const ex=panel.locator('details.calc-examples');if(!await ex.evaluate(el=>el.open))await ex.locator('summary').click();};
 await openExamples();await panel.getByRole('button',{name:'载入并运行 RC 带宽'}).click();
 const rc=panel.locator('[data-calculation="calc-rc"]');await rc.waitFor();await rc.click();
 check(Math.abs(Number(await rc.getAttribute('data-value'))-15877)<3,'Wrong RC bandwidth');
 await panel.locator('[data-calc-marker]').waitFor();
 await panel.getByRole('button',{name:'新建表达式'}).click();
 await panel.getByRole('button',{name:'从图上选曲线'}).click();
 await page.locator('.wb-trace-legend').getByRole('button',{name:'V(OUT)',exact:true}).click();
 await panel.getByRole('button',{name:'插入 /',exact:true}).click();
 await panel.getByLabel('可插入曲线').selectOption('V(IN)');
 await panel.getByRole('button',{name:'插入曲线',exact:true}).click();
 check(await panel.getByLabel('计算器表达式',{exact:true}).inputValue()==='V(OUT) / V(IN)','Graph-pick insertion failed');
 await panel.getByLabel('计算器测量').selectOption('bandwidth');
 await panel.getByLabel('计算器名称').fill('已保存的 RC 比值');
 check(await panel.getByLabel('计算器表达式',{exact:true}).inputValue()==='V(OUT) / V(IN)','Formula insertion stole focus from the measurement name');
 await panel.getByRole('button',{name:'保存表达式',exact:true}).click();
 await panel.getByRole('button',{name:/已保存的 RC 比值.*带宽/}).waitFor();
 await page.reload();await view('计算器');const again=panel.getByRole('button',{name:/已保存的 RC 比值.*带宽/});await again.click();
 check(Math.abs(Number(await again.getAttribute('data-value'))-15877)<3,'Reload lost expression or result');
 await panel.locator('#wb-calculator-plot [data-calc-marker]').waitFor();
 await page.screenshot({path:artifacts+'/calc-rc.png'});
 // Point the cursor at a new range in the plot and restore both endpoints by clicking the saved result.
 const chart=panel.locator('#wb-calculator-plot svg'),box=await chart.boundingBox();
 await panel.locator('[data-calc-cursor="A"]').click();await chart.click({position:{x:Math.round(box.width*.32),y:80}});
 await panel.locator('[data-calc-cursor="B"]').click();await chart.click({position:{x:Math.round(box.width*.75),y:80}});
 const read=async l=>Number(await panel.locator('[data-calc-cursor="'+l+'"]').getAttribute('data-position'));
 const a=await read('A'),b=await read('B');check(a>1&&a<b&&b<1e7,'Plot cursor placement failed');
 await panel.getByLabel('计算器窗口').selectOption('ab');await panel.getByLabel('计算器测量').selectOption('last');
 await panel.getByRole('button',{name:'计算并绘图'}).click();check(await chart.locator('[data-measure-window]').count()===1,'A/B did not produce highlighted window');
 await again.click();check(await read('A')===1&&Math.abs(await read('B')-1e7)<1e-4,'Result did not restore both original cursors');
 // Hit the waveform itself while curve picking is armed.
 await panel.getByRole('button',{name:'新建表达式'}).click();await panel.getByRole('button',{name:'从图上选曲线'}).click();
 const path=page.locator('[data-pick-trace="output"]');await path.scrollIntoViewIfNeeded();
 const at=await path.evaluate(e=>{const point=e.getPointAtLength(e.getTotalLength()*.60).matrixTransform(e.getScreenCTM());return {x:point.x,y:point.y};});
 await page.mouse.click(at.x,at.y);check(await panel.getByLabel('计算器表达式',{exact:true}).inputValue()==='V(OUT)','Waveform hit did not pick OUT');
 return{bandwidthHz:Number(await again.getAttribute('data-value')),savedAfterReload:true};
 `);
 await step('Calculator SRAM and SC locate windows plus cursor integral RMS and edge',`
 await view('计算器');const panel=page.getByRole('region',{name:'波形计算器',exact:true}),ex=panel.locator('details.calc-examples');
 let simulation;
 async function load(name,id){if(!await ex.evaluate(el=>el.open))await ex.locator('summary').click();const finished=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await panel.getByRole('button',{name:'载入并运行 '+name}).click();const response=await finished;check(response.ok(),'Example solve failed');simulation=await response.json();const row=panel.locator('[data-calculation="'+id+'"]');await row.click();return Number(await row.getAttribute('data-value'));}
 const crossings=(node,direction)=>{const col=simulation.nodes.indexOf(node)+1;check(col>0,'Missing raw trigger '+node);const edges=[];for(let i=1;i<simulation.rows.length;i++){const a=simulation.rows[i-1],b=simulation.rows[i];if(direction==='rising'?a[col]<.9&&b[col]>=.9:a[col]>.9&&b[col]<=.9)edges.push(a[0]+(.9-a[col])/(b[col]-a[col])*(b[0]-a[0]));}return edges;};
 const diff=await load('SRAM 读周期位线差分','calc-sram');
 check(diff>.28&&diff<.30,'Wrong signed SRAM sense voltage');
 const plot=panel.locator('#wb-calculator-plot');
 check((await plot.locator('.wb-window-legend').innerText()).includes('ns'),'Missing SRAM time window');
 const bounds=await panel.getByRole('group',{name:'计算器游标'}).innerText();
 const cursor=async letter=>Number(await panel.locator('[data-calc-cursor="'+letter+'"]').getAttribute('data-position'));
 const expectedA=crossings('WLP','rising').find(t=>t>=40e-9),expectedB=crossings('SAE','rising').find(t=>t>expectedA)-50e-12;
 check(Number.isFinite(expectedA)&&Number.isFinite(expectedB)&&Math.abs(await cursor('A')-expectedA)<1e-13&&Math.abs(await cursor('B')-expectedB)<1e-13,'Read cycle not located '+bounds+'; raw expected '+expectedA+' / '+expectedB);
 await panel.getByRole('button',{name:'新建表达式'}).click();
 await panel.getByLabel('计算器表达式',{exact:true}).fill('V(SBLB)-V(SBL)');
 await panel.getByLabel('计算器测量').selectOption('integral');await panel.getByLabel('计算器窗口').selectOption('ab');
 await panel.getByRole('button',{name:'计算并绘图'}).click();
 check((await panel.locator('.calc-readout output').innerText()).includes('V·s'),'No time integral');
 await panel.getByLabel('计算器测量').selectOption('rms');await panel.getByLabel('计算器名称').fill('读窗 RMS');
 await panel.getByRole('button',{name:'保存表达式',exact:true}).click();
 const rms=panel.getByRole('button',{name:/读窗 RMS.*固定 A–B/});await rms.waitFor();
 const v=Number(await rms.getAttribute('data-value'));check(v>0&&v<diff,'RMS outside read signal range');
 await panel.getByRole('button',{name:'显示全程'}).click();await rms.click();
 check((await panel.getByRole('group',{name:'计算器游标'}).innerText())===bounds,'Saved A/B window drift');
 await panel.getByLabel('计算器测量').selectOption('rising');await panel.getByLabel('计算器阈值或目标').fill('.15');await panel.getByRole('button',{name:'计算并绘图'}).click();
 check((await panel.locator('.calc-readout output').innerText()).includes('ns'),'No threshold crossing');
 const error=await load('开关电容积分相末建立误差','calc-sc');
 const output=panel.locator('[data-calculation="calc-sc-output"]');await output.click();
 check(error>.001&&error<.0013&&Number(await output.getAttribute('data-value'))<.0004,'SC settling error failed');
 const expectedScA=crossings('PHI2','rising')[1],expectedScB=crossings('PHI2','falling').find(t=>t>expectedScA)-50e-9;
 check(Number.isFinite(expectedScA)&&Number.isFinite(expectedScB)&&Math.abs(await cursor('A')-expectedScA)<1e-13&&Math.abs(await cursor('B')-expectedScB)<1e-13&&await plot.locator('[data-measure-window]').first().isVisible(),'Wrong phase end: expected '+expectedScA+' / '+expectedScB);
 await page.setViewportSize({width:390,height:844});
 const mobile=await panel.evaluate(el=>{const box=el.getBoundingClientRect();return{width:box.width,content:el.scrollWidth,client:el.clientWidth};});
 check(mobile.content<=mobile.client+2,'Calculator overflows narrow viewport '+JSON.stringify(mobile));await page.screenshot({path:artifacts+'/calc-sc-mobile.png'});await page.setViewportSize({width:1600,height:1050});
 return{bitlineDiffV:diff,sramWindow:[expectedA,expectedB],scWindow:[expectedScA,expectedScB],rmsV:v,virtualErrorV:error,stepErrorV:Number(await output.getAttribute('data-value')),mobile};
 `);
 await step('Calculator history recalls post-run measurements on their original circuit',`
 await view('计算器');const panel=page.getByRole('region',{name:'波形计算器',exact:true}),ex=panel.locator('details.calc-examples');
 async function load(name,id){if(!await ex.evaluate(el=>el.open))await ex.locator('summary').click();await panel.getByRole('button',{name:'载入并运行 '+name}).click();await panel.locator('[data-calculation="'+id+'"]').click();}
 await load('RC 带宽','calc-rc');await panel.getByLabel('计算器名称').fill('归档传输比');
 await panel.getByRole('button',{name:'保存表达式',exact:true}).click();await panel.getByRole('button',{name:/归档传输比.*带宽/}).waitFor();
 await load('开关电容积分相末建立误差','calc-sc-output');
 await view('仿真设置');await page.locator('.wb-tabs').getByRole('tab',{name:/^运行历史/}).click();
 const history=page.locator('.wb-history-row').filter({has:page.getByText('RC 带宽 AC',{exact:true})}).first();
 await history.getByRole('button',{name:'查看快照'}).click();
 await view('计算器');const rc=panel.getByRole('button',{name:/归档传输比.*带宽/});await rc.click();
 check(Math.abs(Number(await rc.getAttribute('data-value'))-15877)<3,'Historical entry selected another run');
 check(await panel.getByRole('button',{name:'保存表达式',exact:true}).isDisabled(),'Historical readback overwrote active test');
 await view('仿真设置');await history.getByRole('button',{name:'载入该点测试台'}).click();await view('计算器');
 await rc.click();check(await panel.getByRole('button',{name:'保存表达式',exact:true}).isEnabled(),'Restored calculator not editable');
 return{recallAfterCircuitSwitch:true,restoredNotes:true};
 `);
 await step('Batch expressions use the saved limits on a user configured sweep',`
 await view('计算器');const calc=page.getByRole('region',{name:'波形计算器',exact:true}),examples=calc.locator('.calc-examples');
 if(!await examples.evaluate(e=>e.open))await examples.locator('summary').click();
 await examples.getByRole('button',{name:'载入并运行 开关电容积分相末建立误差'}).click();
 await calc.locator('[data-calculation="calc-sc-output"]').click();
 await calc.getByLabel('计算器名称').fill('自定义步进误差');await calc.getByLabel('表达式验收上限').fill('250u');await calc.getByRole('button',{name:'保存表达式',exact:true}).click();
 await tab('参数扫描');await page.getByLabel('启用参数扫描',{exact:true}).check();await page.getByLabel('扫描值列表',{exact:true}).fill('27,85');await page.getByRole('button',{name:'运行启用分析',exact:true}).click();
 const results=page.getByRole('region',{name:'计算器表达式验收',exact:true});
 await results.getByLabel('批次测量表达式').selectOption({label:'自定义步进误差'});await results.getByText(new RegExp('已测 2 / 2')).waitFor();
 check((await results.innerText()).includes('250u'),'Frozen edited limit missing');
 check(await results.locator('tr[data-output-status="fail"]').count()>0,'Custom upper bound not used');
 await results.getByRole('button',{name:/查看最差点/}).click();const evidence=results.getByRole('region',{name:'批次表达式原始波形'});
 await evidence.locator('[data-measure-window="calc-sc-output"]').waitFor();check(Number(await evidence.getAttribute('data-window-stop'))>19e-6,'Wrong time window');
 return{customGoal:'250u',run:await evidence.getAttribute('data-run-id')};
 `);
 await step('Batch expressions replay original worst sweep PVT and Monte points after refresh',`
 const proof=[];
 for(const kind of ['sweep','monte','pvt']){
  const tabName=kind==='sweep'?'参数扫描':kind==='monte'?'蒙特卡洛':'PVT 条件矩阵';await tab(tabName);
  const req=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
  if(kind==='pvt'){await page.getByRole('button',{name:'载入 SRAM 与积分器表达式矩阵'}).click();await page.getByRole('button',{name:'运行 PVT 矩阵'}).click();}
  else {const details=page.locator('details').filter({has:page.getByText('运行表达式验收示例',{exact:true})});if(!await details.evaluate(e=>e.open))await details.locator('summary').click();await details.getByRole('button',{name:kind==='sweep'?'运行 SRAM 位线差分示例':'运行积分相末误差示例'}).click();}
  const res=await req;check(res.ok(),await res.text());const seed=await res.json(),url=new URL('/api/workbench/batches/'+seed.id,page.url()).href;
  let batch;
  for(let attempt=0;attempt<400;attempt++){
   batch=await (await page.request.get(url)).json();if(batch.state==='complete')break;
   if(batch.state!=='running')throw Error('Unexpected '+kind+' terminal state '+batch.state);
   await page.waitForTimeout(200);
  }
  check(batch.state==='complete'&&!batch.failed,kind+' batch incomplete '+JSON.stringify(batch.report.rows?.map(r=>[r.state,r.error])));
  if(kind==='monte'){await page.reload();await tab(tabName);}
  const panel=page.getByRole('region',{name:kind==='pvt'?'SRAM 首读 · 位线差分 · 表达式验收':'计算器表达式验收',exact:true});
  const id=kind==='monte'?'calc-sc-output':'calc-sram';await panel.getByLabel('批次测量表达式').selectOption(id);
  const rows=kind==='monte'?batch.report.samples.map(s=>({metric:s.calculations.find(m=>m.id===id),run:s.jobs[0].runId})):batch.report.rows.filter(r=>kind!=='pvt'||r.bench===0).map(r=>({metric:r.calculations.find(m=>m.id===id),run:r.runId}));
  await panel.getByText(new RegExp('已测 '+rows.length+' / '+rows.length)).waitFor();
  const worst=rows.filter(r=>r.metric.margin!==null).sort((a,b)=>a.metric.margin-b.metric.margin)[0];await panel.getByRole('button',{name:/查看最差点/}).click();
  const ev=panel.getByRole('region',{name:'批次表达式原始波形'});await ev.locator('[data-measure-window="'+id+'"]').waitFor();
  check(await ev.getAttribute('data-run-id')===worst.run,'Opened another simulation');
  check(Number(await ev.getAttribute('data-window-start'))===worst.metric.window.start&&Number(await ev.getAttribute('data-window-stop'))===worst.metric.window.stop,'Incorrect archived window');
  await ev.getByText('本次仿真日志',{exact:true}).click();check((await ev.locator('pre').last().innerText()).includes('No. of Data Rows'),'Missing actual solver log');
  proof.push({kind,id,points:rows.length,worst:worst.metric.value,margin:worst.metric.margin,run:worst.run});
 }
 return proof;
 `);
 await step('Joint PVT mismatch compares yields and opens the original sample and window',`
 await tab('参数扫描');await page.getByLabel('并行任务数',{exact:true}).selectOption('4');
 await tab('PVT 条件矩阵');
 const panel=page.getByRole('region',{name:'多测试台 PVT 条件矩阵',exact:true});
 await panel.getByRole('button',{name:'载入 SRAM 与积分器 PVT × 失配示例'}).click();
 check(await panel.getByLabel('每条件样本数').inputValue()==='12','Wrong preset count');
 const healthUrl='**/api/health';
 await page.route(healthUrl,async route=>{const real=await route.fetch();const state=await real.json();delete state.pvtMismatch;await route.fulfill({response:real,json:state});});
 let sent=false;const track=req=>{if(req.method()==='POST'&&req.url().endsWith('/api/workbench/batches'))sent=true;};
 page.on('request',track);
 await panel.getByRole('button',{name:'运行 PVT 矩阵',exact:true}).click();
 await panel.getByText(/当前端口的仿真服务仅支持标称 PVT/).waitFor();
 await page.unroute(healthUrl);page.off('request',track);check(!sent,'A nominal-only service incorrectly received a mismatch batch');
 const accepted=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
 await panel.getByRole('button',{name:'运行 PVT 矩阵',exact:true}).click();
 const response=await accepted;check(response.ok(),await response.text());
 const id=(await response.json()).id,url=new URL('/api/workbench/batches/'+id,page.url()).href;
 let batch;
 for(let i=0;i<475;i++){
  batch=await(await page.request.get(url)).json();
  if(batch.state==='complete')break;
  check(batch.state==='running','Batch '+batch.state);
  await page.waitForTimeout(200);
 }
 check(batch.state==='complete'&&batch.total===192&&!batch.failed,'Incomplete mismatched matrix '+[batch.state,batch.total,batch.failed]);
 await page.reload();await tab('PVT 条件矩阵');await panel.getByLabel('归档矩阵').selectOption(id);
 const compare=panel.getByRole('region',{name:'各条件失配对比'}),detail=compare.getByRole('region',{name:'条件失配样本'}),proof=[];
 for(const [bench,metric] of [[0,'calc-sram'],[1,'calc-sc-output']]){
  await compare.getByLabel('比较测试台').selectOption(String(bench));await compare.getByLabel('比较指标').selectOption(metric);
  const conditions=batch.report.conditions.map((c,idx)=>{
   const draws=batch.report.rows.filter(r=>r.condition===idx&&r.bench===bench).map(r=>({r,m:r.calculations.find(m=>m.id===metric)}));
   check(draws.length===12&&draws.every(d=>Number.isFinite(d.m.margin)),'Missing measure');
   const pass=draws.filter(d=>d.m.status==='pass').length;
   return {idx,c,draws,pass,worst:draws.slice().sort((a,b)=>a.m.margin-b.m.margin)[0]};
  });
  check(await compare.getByRole('img',{name:'共同量程下的 P5 至 P95'}).count()===8,'Missing cross-condition distributions');
  for(const g of conditions){
   const cells=compare.locator('[data-mismatch-condition="'+g.idx+'"] td');
   check(await cells.nth(3).innerText()===(100*g.pass/12).toFixed(1)+'%','Yield mismatch');
  }
  const g=conditions.slice().sort((a,b)=>a.pass-b.pass||a.worst.m.margin-b.worst.m.margin||a.idx-b.idx)[0];
  await compare.getByRole('button',{name:/查看最差条件/}).click();
  const verify=async d=>{
   const ev=detail.locator('[data-run-id="'+d.r.runId+'"]');
   await ev.locator('[data-measure-window="'+metric+'"]').waitFor();
   check(await detail.getAttribute('data-selected-condition')===String(g.idx),'Wrong condition');
   check(await detail.getByLabel('查看样本').inputValue()===String(d.r.sample),'Wrong paired draw');
   check(Number(await ev.getAttribute('data-window-start'))===d.m.window.start&&Number(await ev.getAttribute('data-window-stop'))===d.m.window.stop,'Wrong window');
   return ev;
  };
  const ev=await verify(g.worst);await ev.getByText('本次仿真日志',{exact:true}).click();
  check((await ev.locator('pre').last().innerText()).includes('No. of Data Rows'),'Missing raw SPICE log');
  const bins=await detail.locator('[data-mc-bin]').evaluateAll(nodes=>nodes.reduce((n,e)=>n+Number(e.dataset.mcBin),0));
  check(bins===12&&await detail.getByRole('img',{name:'蒙特卡洛经验 CDF'}).count()===1,'Incomplete distribution');
  const another=g.draws.find(d=>d.r.sample!==g.worst.r.sample);await detail.getByLabel('查看样本').selectOption(String(another.r.sample));await verify(another);
  proof.push({metric,conditions:conditions.map(h=>({condition:h.c,pass:h.pass,total:12})),worst:g.c,sample:g.worst.r.sample,value:g.worst.m.value,unit:g.worst.m.unit,margin:g.worst.m.margin,window:g.worst.m.window,run:g.worst.r.runId});
 }
 return proof;
 `);
 await step('Adaptive sampling screens eight corners and appends only the chosen conditions',`
 await tab('参数扫描');await page.getByLabel('并行任务数',{exact:true}).selectOption('4');
 await tab('PVT 条件矩阵');const panel=page.getByRole('region',{name:'多测试台 PVT 条件矩阵',exact:true});
 let id=${JSON.stringify(process.env.PVT_SCREENING_ARCHIVE||'')};
 if(!id){
  await panel.getByRole('button',{name:'四样本初筛 · SRAM 与积分器'}).click();
  const submitted=page.waitForResponse(r=>r.url().endsWith('/api/workbench/batches')&&r.request().method()==='POST');
  await panel.getByRole('button',{name:'运行 PVT 矩阵'}).click();
  const res=await submitted;check(res.ok(),await res.text());id=(await res.json()).id;
 }
 const url=new URL('/api/workbench/batches/'+id,page.url()).href;
 const waitDone=async()=>{for(let i=0;i<420;i++){
   const b=await(await page.request.get(url)).json();if(b.state==='complete'){check(!b.failed,'solver failure');return b;}
   check(b.state==='running','unexpected '+b.state);await page.waitForTimeout(200);
  }throw Error('timed out');};
 const initial=await waitDone();check(initial.total===64,'screening count');
 await panel.getByLabel('归档矩阵').selectOption(id);
 await panel.getByText(/已获得有效指标 64[/]64/).waitFor();
 const compare=panel.getByRole('region',{name:'各条件失配对比'}),metrics=['calc-sram','calc-sc-output'],selection=[];
 const chooseMetric=async b=>{await compare.getByLabel('比较测试台').selectOption(String(b));await compare.getByLabel('比较指标').selectOption(metrics[b]);};
 for(const [bi,metric] of metrics.entries()){
  await chooseMetric(bi);
  const groups=initial.report.conditions.map((c,i)=>{
   const m=initial.report.rows.filter(r=>r.condition===i&&r.bench===bi).map(r=>r.calculations.find(v=>v.id===metric));
   return {i,pass:m.filter(v=>v.status==='pass').length,margin:Math.min(...m.map(v=>v.margin))};
  }).sort((a,b)=>a.pass-b.pass||a.margin-b.margin||a.i-b.i);
  const i=groups[0].i;
  const pick=compare.getByRole('button',{name:'勾选当前指标的最差条件'});
  if(!selection.includes(i)){await pick.click();}
  check(await compare.locator('[data-mismatch-condition="'+i+'"] input').isChecked(),'wrong screening pick for '+metric+'; expected '+i+'; selected '+await compare.locator('tr:has(input:checked)').allTextContents());
  selection.push(i);
 }
 await compare.getByLabel('每个选中条件增加').fill('12');
 const appended=page.waitForResponse(r=>r.url()===url+'/append'&&r.request().method()==='POST');
 await compare.getByRole('button',{name:'追加所选条件',exact:true}).click();
 const extension=await appended;check(extension.ok(),await extension.text());
 await page.reload();await tab('PVT 条件矩阵');await panel.getByLabel('归档矩阵').selectOption(id);
 const done=await waitDone();
 check(done.done===64+24*new Set(selection).size,'wrong number of additional solves');
 check(done.report.rounds.length===1&&done.report.sampling.seed===7,'wrong round or seed');
 check(JSON.stringify(done.report.rows.slice(0,64))===JSON.stringify(initial.report.rows),'reran an old point');
 const proof=[];
 for(const [bi,metric] of metrics.entries()){
  await chooseMetric(bi);const i=selection[bi];
  await compare.locator('[data-mismatch-condition="'+i+'"] button').click();
  const detail=compare.getByRole('region',{name:'条件失配样本'}),hist=detail.getByRole('region',{name:'样本数与统计变化'});
  const rows=done.report.rows.filter(r=>r.condition===i&&r.bench===bi);
  const stages=[];
  for(const through of [4,16]){
   const m=rows.filter(r=>r.sample<=through).map(r=>r.calculations.find(x=>x.id===metric)),wins=m.filter(v=>v.status==='pass').length;
   const tr=hist.locator('tr[data-through="'+through+'"]');await tr.getByText(through+' / '+through,{exact:true}).waitFor();
   const cells=tr.locator('td');
   check(await cells.nth(3).innerText()===(100*wins/through).toFixed(1)+'%','yield');
   await hist.getByLabel('查看累计分布').selectOption(String(through));
   const count=await hist.locator('[data-mc-bin]').evaluateAll(ns=>ns.reduce((s,e)=>s+Number(e.dataset.mcBin),0));
   check(count===through,'histogram count');
   check(await hist.locator('[data-cdf-baseline="4"]').count()===(through===4?0:1),'initial CDF overlay');
   stages.push({through,wins,interval:await cells.nth(4).innerText(),quantiles:await cells.nth(5).innerText()});
  }
  await detail.getByLabel('查看样本').selectOption('16');const last=rows.find(r=>r.sample===16);
  const wave=detail.locator('[data-run-id="'+last.runId+'"]');await wave.locator('[data-measure-window="'+metric+'"]').waitFor();
  const w=last.calculations.find(v=>v.id===metric).window;
  check(Number(await wave.getAttribute('data-window-start'))===w.start&&Number(await wave.getAttribute('data-window-stop'))===w.stop,'lost appended sample window');
  proof.push({metric,condition:done.report.conditions[i],stages});
 }
 return {batch:id,total:done.total,proof};
 `);
 await step('Workbench views start on the drawing and open Plot and calculator only on request',`
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>localStorage.setItem('signal-lab:workbench-layout-v1',JSON.stringify({version:1,mode:'stack',library:true,properties:true,outputsOpen:true,focused:false,ratio:56})));
 await page.reload();const nav=page.getByRole('navigation',{name:'工作台工具'});await nav.waitFor();
 const canvas=page.getByRole('group',{name:'可编辑电路画布'}),calc=page.getByRole('region',{name:'波形计算器'}),plot=page.getByRole('region',{name:'波形与指标'}),sim=page.getByRole('region',{name:'仿真控制台'});
 const clean=async()=>check(await canvas.isVisible()&&!await plot.isVisible()&&!await calc.isVisible()&&!await sim.isVisible()&&!await page.locator('#workbench-raw').isVisible()&&!await page.locator('#workbench-library').isVisible()&&!await page.locator('#workbench-properties').isVisible(),'Default must be drawing only');
 await clean();await page.screenshot({path:artifacts+'/editor-default.png'});
 await library();await page.getByRole('button',{name:'RC 低通 / 阶跃',exact:true}).click();await page.getByRole('button',{name:'器件库',exact:true}).click();
 await tab('参数扫描');const newTest=page.getByRole('button',{name:'为当前电路新建测试',exact:true});if(await newTest.count())await newTest.click();await view('原理图');
 const selection=page.getByRole('status',{name:'选中对象信息'});
 const outputWire=page.locator('[data-wire="w2"] .sch-wire-hit');
 await outputWire.scrollIntoViewIfNeeded();
 const hit=await outputWire.evaluate(path=>{
  const p=path.getPointAtLength(path.getTotalLength()*.45).matrixTransform(path.getScreenCTM());
  return {x:p.x,y:p.y};
 });
 await page.mouse.click(hit.x,hit.y);
 await selection.getByText('n2',{exact:true}).waitFor();
 check((await selection.innerText()).includes('R1.P ↔ C1.P'),'Wire endpoints missing from selection');
 await page.locator('[data-device="R1"] .sch-device-hit').click();
 await selection.getByText('10 kΩ',{exact:true}).waitFor();
 check((await selection.innerText()).includes('P → n2'),'Device pin and wire net disagree');
 await page.getByRole('button',{name:'放大画布'}).click();const box=await canvas.getAttribute('viewBox');
 const done=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'运行快捷仿真',exact:true}).click();const response=await done;check((await response.json()).engine==='ngspice','Expected ngspice');
 await page.getByText('结果就绪',{exact:true}).waitFor();await clean();
 await page.locator('[data-device="R1"] .sch-device-hit').click();
 const actions=page.getByRole('group',{name:'选中对象操作'});await actions.getByRole('button',{name:'新建计算器表达式',exact:true}).click();
 await calc.getByLabel('计算器表达式').waitFor();await page.waitForFunction(()=>document.querySelector('input[aria-label="计算器表达式"]')?.value==='V(n2)');check(await calc.getByLabel('计算器表达式').inputValue()==='V(n2)','Selection was not sent to calculator');
 await view('原理图');await page.getByRole('button',{name:'R1 引脚 N',exact:true}).click();
 await selection.getByText('选中引脚 N → n1',{exact:true}).waitFor();
 await actions.getByRole('button',{name:'新建计算器表达式',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('input[aria-label="计算器表达式"]')?.value==='V(n1)');
 await view('原理图');await actions.getByRole('button',{name:'添加 n1 波形',exact:true}).click();
 await plot.getByRole('group',{name:'波形输出图例'}).getByRole('button',{name:'V(n1)',exact:true}).waitFor();
 await view('原理图');await actions.getByRole('button',{name:'设为差分正端',exact:true}).click();
 await page.getByRole('button',{name:'R1 引脚 P',exact:true}).click();
 check((await setup()).outputs.some(o=>o.positive==='n1'&&o.negative==='n2'),'Differential probe lost selected pin polarity');
 await page.getByRole('button',{name:'选择 / 拖动',exact:true}).click();
 await view('原理图');await page.getByRole('button',{name:'资源',exact:true}).click();
 const resources=page.getByRole('region',{name:'仿真资源与容量'});await resources.getByText('内存预算',{exact:true}).waitFor();
 check((await resources.innerText()).includes('最多 32 路'),'Missing parallel budget');await resources.getByRole('button',{name:'关闭资源面板',exact:true}).click();await clean();

 await view('Plot 波形');await plot.locator('.wb-wave-plot').first().waitFor();check(!await calc.isVisible()&&!await canvas.isVisible(),'Plot should show waveform only');
 await view('计算器');const formula=calc.getByLabel('计算器表达式');await formula.fill('');await calc.getByRole('button',{name:'从图上选曲线'}).click();
 await plot.locator('.wb-trace-legend button').first().click();await formula.waitFor();const inserted=await formula.inputValue();check(inserted.includes('V('),'No curve inserted');
 await view('原理图');check(await canvas.getAttribute('viewBox')===box,'Schematic zoom changed');await view('计算器');check(await formula.inputValue()===inserted,'Draft lost');
 await tab('PVT 条件矩阵');await view('原理图');await view('仿真设置');await sim.getByRole('region',{name:'多测试台 PVT 条件矩阵'}).waitFor();
 await view('结果与日志');check(await page.locator('#workbench-raw').isVisible()&&!await plot.isVisible()&&!await calc.isVisible(),'Log isolation failed');
 await page.getByRole('button',{name:'布局',exact:true}).click();await page.getByLabel('工作区视图').selectOption('split');
 await plot.waitFor();check(await canvas.isVisible()&&await page.getByRole('separator',{name:'电路与波形分屏比例'}).isVisible(),'Explicit split should show drawing and Plot');
 await page.reload();await nav.waitFor();await clean();await page.setViewportSize({width:390,height:844});await page.screenshot({path:artifacts+'/editor-mobile.png'});check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile overflow');
 await view('计算器');await calc.waitFor();await view('原理图');await clean();return {inserted,screenWidths:[1440,390]};
 `);
 await step('Workbench views route MOS pin actions and subcircuit operating points to the selected terminals',`
 await page.setViewportSize({width:1440,height:900});
 await library();await page.getByRole('button',{name:'MOS 共源放大器',exact:true}).click();
 await page.getByRole('button',{name:'器件库',exact:true}).click();
 const info=page.getByRole('status',{name:'选中对象信息'});
 const actions=page.getByRole('group',{name:'选中对象操作'});
 const gate=page.getByRole('button',{name:'MN1 引脚 G',exact:true});
 await gate.press('Enter');await info.getByText('选中引脚 G → n2',{exact:true}).waitFor();
 await actions.getByRole('button',{name:'添加 n2 波形',exact:true}).waitFor();
 await actions.getByRole('button',{name:'编辑 MN1 属性',exact:true}).click();
 await page.locator('#workbench-properties').getByRole('button',{name:'S → 0',exact:true}).click();
 await info.getByText('选中引脚 S → 0',{exact:true}).waitFor();
 await page.getByRole('button',{name:'属性与仿真',exact:true}).click();
 await library();await page.getByRole('button',{name:'开关电容积分器 · 两相时钟',exact:true}).click();
 await page.getByRole('button',{name:'器件库',exact:true}).click();
 const solved=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'运行快捷仿真',exact:true}).click();
 const data=await(await solved).json();
 const paths=data.mosOperatingPoints.map(m=>m.path).filter(path=>path.startsWith('XOTA1/'));
 check(paths.length>0,'Missing simulated OTA operating points');
 await page.getByRole('button',{name:'XOTA1 引脚 INP',exact:true}).click();
 await actions.getByRole('button',{name:'查看直流工作点',exact:true}).click();
 const op=page.getByRole('dialog',{name:'MOS 工作点',exact:true});
 const path=await op.getByLabel('工作点 MOS 实例').inputValue();
 check(paths.includes(path),'Operating point did not belong to the selected instance');
 await op.getByRole('button',{name:'关闭 MOS 工作点'}).click();
 return {path,gate:'n2',source:'0'};
 `);
 await step('Workbench views preserve the saved schematic through incomplete edits and reloads',`
 await library();await page.getByRole('button',{name:'MOS 共源放大器',exact:true}).click();
 const field=page.getByLabel('RD value',{exact:true}),notice=page.getByRole('status',{name:'原理图保存状态'});
 const edit=async()=>{
  await page.locator('[data-device="RD"] .sch-device-hit').click();
  if(!await field.isVisible())await page.getByRole('button',{name:'编辑 RD 属性',exact:true}).click();
  await field.waitFor();
 };
 const stored=()=>page.evaluate(()=>localStorage.getItem('signal-lab:schematic-v1'));
 await edit();await field.fill('12k');const good=await stored();
 check(JSON.parse(good).devices.find(d=>d.id==='RD').values.value==='12k','Valid edit was not saved');
 await field.fill('');await notice.waitFor();
 check(await field.inputValue()===''&&await stored()===good,'Incomplete input overwrote the saved graph or was discarded');
 await notice.getByRole('button',{name:'恢复已保存版本'}).click();await notice.waitFor({state:'hidden'});
 await edit();check(await field.inputValue()==='12k','Discard did not restore the saved graph');
 await field.fill('invalid');await notice.waitFor();
 await field.fill('15k');await notice.waitFor({state:'hidden'});
 check((await saved()).devices.find(d=>d.id==='RD').values.value==='15k','Saving did not resume after correction');
 await field.fill('');await notice.waitFor();
 return {lastSaved:'15k'};
 `);
 // A native beforeunload prompt interrupts run-code. Accept it as a separate CLI action.
 if(!process.env.WORKBENCH_UI_FOCUS||process.env.WORKBENCH_UI_FOCUS==='views'){
  await command(['run-code','async(page)=>{await page.reload();}']);
  await command(['dialog-accept']);
 }
 await step('Workbench views protect unreadable saved data until explicitly backed up',`
 await page.locator('[data-device="RD"] .sch-device-hit').click();
 const field=page.getByLabel('RD value',{exact:true});
 if(!await field.isVisible())await page.getByRole('button',{name:'编辑 RD 属性',exact:true}).click();
 const notice=page.getByRole('status',{name:'原理图保存状态'});
 check(await field.inputValue()==='15k'&&!await notice.isVisible(),'Reload did not restore the last valid MOS circuit');
 const key='signal-lab:schematic-v1';
 const broken=await saved();broken.devices.find(d=>d.id==='RD').values.value='';
 const raw=JSON.stringify(broken);
 await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw});
 await page.reload();
 await notice.getByRole('button',{name:'导出原始数据'}).waitFor();
 await library();await page.getByRole('button',{name:'CMOS 反相器',exact:true}).click();
 check(await page.evaluate(key=>localStorage.getItem(key),key)===raw,'An ordinary edit overwrote unreadable data');
 await notice.getByRole('button',{name:'备份原始数据并保存当前图纸'}).click();
 await notice.waitFor({state:'hidden'});
 const backups=await page.evaluate(key=>Object.keys(localStorage).filter(k=>k.startsWith(key+':recovery:')).map(k=>localStorage.getItem(k)),key);
 check(backups.includes(raw),'Original invalid data was not backed up verbatim');
 check((await saved()).devices.some(d=>d.kind==='PMOS'),'Current graph was not saved after explicit recovery');
 return {originalProtected:true,backups:backups.length};
 `);
 console.log('UI PASS '+report.steps.length+' scenarios; '+artifacts);
}catch(e){console.error(e);process.exitCode=1;try{await command(['run-code',`async(page)=>{await page.screenshot({path:${JSON.stringify(artifacts.replaceAll('\\','/')+'/failure.png')}});return{url:page.url(),text:await page.locator('.wb-simulation').innerText()};}`]);}catch{}}
finally{await command(['console','warning']).then(s=>fs.writeFileSync(path.join(artifacts,'browser-console.txt'),s)).catch(()=>{});await command(['close']).catch(()=>{});}
