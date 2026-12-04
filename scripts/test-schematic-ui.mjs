import { playwrightCliPath, uiBrowserArgs, uiWorkbenchHelpers, prepareLegacyWorkbenchCode } from './ui-test-runtime.mjs';
// Existing Playwright CLI only. Browser plugin not available in this environment.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { newDevice, newSubcircuitDevice, schematicExample } from '../src/schematic.ts';
const execute = promisify(execFile), origin = process.argv[2] || 'http://127.0.0.1:5194';
if (new URL(origin).hostname !== '127.0.0.1') throw Error('Use exact localhost.');
const cli = playwrightCliPath();
const artifacts = path.resolve(process.env.ARTIFACT_DIR || path.join(os.tmpdir(), 'schematic-qa-' + Date.now())), session = 'schematic-check-' + Date.now();
fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, 'invalid-circuit.json'), JSON.stringify({format:'signal-lab-schematic',version:999}));
fs.writeFileSync(path.join(artifacts, 'invalid-library.json'), JSON.stringify({format:'signal-lab-cell-library',version:999,definitions:[]}));
const conflictMos=schematicExample('mos'),clashingSource=structuredClone(conflictMos.devices.find(d=>d.id==='VDD'));
clashingSource.id='CLASH';clashingSource.values.dc='2';conflictMos.devices.push(clashingSource);conflictMos.analysis.kind='op';conflictMos.wires.push({id:'clash_p',a:{device:'CLASH',pin:'p'},b:{device:'VDD',pin:'p'}},{id:'clash_n',a:{device:'CLASH',pin:'n'},b:{device:'G1',pin:'p'}});
fs.writeFileSync(path.join(artifacts,'conflict-mos.json'),JSON.stringify(conflictMos));
const labeledMos=schematicExample('mos');
const supply=labeledMos.wires.find(wire=>wire.id==='w6'),remoteSupply={device:'RD',pin:'p'};
labeledMos.wires=labeledMos.wires.filter(wire=>wire!==supply);
labeledMos.labels=[
 {id:'supply',name:'VDD',anchor:supply.a,dx:18,dy:-10},
 {id:'load-supply',name:'vdd',anchor:remoteSupply,dx:18,dy:-10},
];
fs.writeFileSync(path.join(artifacts,'labeled-mos.json'),JSON.stringify(labeledMos));
const nested=advancedSchematicExample('sc-integrator'), ota=nested.definitions[0];
const wrap={...ota,id:'wrap',name:'WRAP',devices:[newSubcircuitDevice(ota,'INNER',0,0)],wires:[],labels:[],
 ports:ota.ports.map(p=>({...p,anchor:{device:'INNER',pin:p.name}}))};
nested.definitions.push(wrap);nested.devices.find(d=>d.id==='XOTA1').cell=wrap.id;
fs.writeFileSync(path.join(artifacts,'nested-editor.json'),JSON.stringify(nested));
function testDrawing(name,parts,connections,labels){
 const term=key=>{const [device,pin]=key.split(':');return {device,pin};};
 const graph={...schematicExample('blank'),title:name,
  devices:parts.map(([kind,id,x,y,rotation=0])=>({...newDevice(kind,id,x,y),rotation})),
  wires:connections.map(([id,a,b,points=[]])=>({id,a:term(a),b:term(b),points})),
  labels:labels.map(([id,name,anchor])=>({id,name,anchor:term(anchor),dx:20,dy:-20}))};
 fs.writeFileSync(path.join(artifacts,name+'.json'),JSON.stringify(graph));
}
testDrawing('routing-preview',[['V','V1',160,240],['R','R1',600,200,90],['C','C1',400,400],['GND','G1',600,480],['J','J1',400,200]],
 [['left','V1:p','J1:p'],['right','J1:p','R1:n'],['down','J1:p','C1:p'],['ret1','V1:n','G1:p',[{x:160,y:480}]],['ret2','R1:p','G1:p',[{x:680,y:200},{x:680,y:480}]],['ret3','C1:n','G1:p',[{x:400,y:480}]]],
 [['label-s','SIGNAL','J1:p']]);
testDrawing('dc-diagnostics',[['GND','G1',420,500],['R','R1',140,240],['NMOS','MN1',400,240],['PMOS','MP1',620,240],['C','C1',820,240],['C','C2',1000,240]],
 [['gate','MN1:g','MP1:g'],['hold','C1:p','C2:p'],...['R1:n','MN1:s','MN1:b','MN1:d','MP1:s','MP1:b','MP1:d','C1:n','C2:n'].map((p,i)=>['g'+i,p,'G1:p'])],
 [['sense','SENSE','MN1:g'],['holdname','HOLD','C1:p']]);
const report = { origin, browser: 'Edge / Playwright; Browser plugin not available', steps: [] };
const command = async args => (await execute(process.execPath, [cli, ...args, '-s=' + session, '--raw'], { cwd: artifacts, windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 })).stdout;
async function step(name, body) {
 if(process.env.SCHEMATIC_UI_FOCUS==='routing'&&!name.startsWith('Routing '))return;
 if(process.env.SCHEMATIC_UI_FOCUS==='hierarchy'&&!name.startsWith('Hierarchy '))return;
 if(process.env.SCHEMATIC_UI_FOCUS==='mos'&&!/^(MOS |Floating |Click PMOS|Failed simulation|SC subcircuit)/.test(name))return;
 const source = `async(page)=>{const origin=${JSON.stringify(origin)},artifacts=${JSON.stringify(artifacts.replaceAll('\\','/'))};const check=(v,m)=>{if(!v)throw Error(m);};const canonical=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-v1')));${uiWorkbenchHelpers}

const prepareTarget=async target=>{await (${prepareLegacyWorkbenchCode})(target);await target.getByRole('navigation',{name:'工作台工具'}).getByRole('button',{name:'原理图',exact:true}).click();if(!await target.locator('#workbench-library').isVisible())await target.getByRole('button',{name:'器件库',exact:true}).click();if(!await target.locator('#workbench-properties').isVisible())await target.getByRole('button',{name:'属性与仿真',exact:true}).click();};
const targetEdit=async(target,name)=>{const b=target.getByRole('button',{name,exact:true});if(!await b.isVisible())await target.locator('.wb-edit-commands summary').click();await b.click();};
const quick=async()=>{await wb.editor();const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await page.getByRole('button',{name:'运行快捷仿真',exact:true}).click();await pending;await page.waitForFunction(()=>!document.querySelector('[aria-label="运行快捷仿真"]')?.disabled);await wb.raw();};
const drawing=async()=>{if(await page.getByRole('navigation',{name:'工作台工具'}).isVisible())await wb.editor();};
const probePlot=async()=>{await wb.raw();await page.getByRole('button',{name:'在 Plot 查看探针波形',exact:true}).click();};
const choose=async name=>{await wb.library();await page.getByRole('button',{name,exact:true}).click();};
const editClick=async name=>{await wb.editor();await page.getByRole('button',{name,exact:true}).click();};
const fileClick=async name=>{await wb.files();await page.getByRole('button',{name,exact:true}).click();};
const fillLabel=async value=>{await editClick('放置 Label L');await page.getByLabel('待放置 Label 名称',{exact:true}).fill(value);};
await wb.editor();await wb.library();await wb.properties();
${body}}`;
 const output = await command(['run-code', source]); let result;
 try { result = JSON.parse(output.trim()); } catch { throw Error(name + ': ' + output.slice(0, 5000)); }
 report.steps.push({ name, result }); fs.writeFileSync(path.join(artifacts, 'ui-results.json'), JSON.stringify(report, null, 2)); console.log('PASS ' + name);
}
try {
 await command(['open', origin + '/#workbench', ...uiBrowserArgs()]);
 await command(['run-code',prepareLegacyWorkbenchCode]);
 await step('Entry and actual RC transient result', `
 await page.setViewportSize({width:1600,height:1050});await page.getByRole('heading',{name:'电路工作台',exact:true}).waitFor();
 check(await page.title()==='Signal Lab · 信号实验室','Wrong title');check(!await page.locator('vite-error-overlay').count(),'Framework overlay');
 await choose('RC 低通 / 阶跃');await wb.files();await page.getByLabel('电路名称',{exact:true}).fill('RC 瞬态验证');await quick();await page.locator('.sch-result-heading').getByText(/TRAN ·/).waitFor();
 check((await page.locator('.spice-log pre').innerText()).includes('No. of Data Rows'),'No actual engine log');
 check(!await page.locator('.sch-warning').count(),'Fresh simulation marked stale');
 await page.getByLabel('电压探针',{exact:true}).selectOption('C1:p');await probePlot();check(await page.getByRole('img',{name:'TRAN 节点电压',exact:true}).count()===1,'No waveform');
 await wb.raw();await page.getByLabel('在画布标注 DC 工作点',{exact:true}).check();await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/rc-desktop.png'});return{url:page.url(),viewport:'1600x1050',pointsText:await (async()=>{await wb.raw();return page.locator('.sch-result-heading').innerText();})()};`);
 await step('Drag, attached wires, undo, rotation and device deletion', `
 const before=await saved();await editClick('选择 / 拖动');const canvas=page.locator('.sch-canvas');await wb.editor();await canvas.scrollIntoViewIfNeeded();
 const device=page.locator('[data-device="R1"] .sch-device-hit');const box=await device.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+65,box.y+box.height/2+35,{steps:8});await page.mouse.up();
 const after=await saved();check(JSON.stringify(before.wires)===JSON.stringify(after.wires),'Drag detached wires');check(before.devices.find(d=>d.id==='R1').x!==after.devices.find(d=>d.id==='R1').x,'Drag did not move device');
 await page.getByRole('button',{name:'撤销',exact:true}).click();check(JSON.stringify((await saved()).devices)===JSON.stringify(before.devices),'Undo drag failed');
 await device.click();await wb.edit('旋转 R');check((await saved()).devices.find(d=>d.id==='R1').rotation===180,'Rotation failed');await page.getByRole('button',{name:'撤销',exact:true}).click();
 await choose('电容');await canvas.click({position:{x:200,y:150}});check((await saved()).devices.length===5,'Palette placement failed');await wb.edit('删除');check((await saved()).devices.length===4,'Delete failed');return{dragAndUndo:true,rotate:true,placeAndDelete:true};`);
 await step('Build voltage divider with palette and pin-to-pin wires; solve OP', `
 await fileClick('新建');const canvas=page.locator('.sch-canvas');
 const place=async(name,x,y)=>{await page.getByRole('button',{name,exact:true}).click();await wb.editor();await canvas.scrollIntoViewIfNeeded();const p=await canvas.evaluate((e,args)=>{const p=new DOMPoint(args[0],args[1]).matrixTransform(e.getScreenCTM());const r=e.getBoundingClientRect();return{x:p.x-r.left,y:p.y-r.top};},[x,y]);await canvas.click({position:p});};
 await place('电阻',420,180);await place('电阻',420,300);await place('VDC',220,260);await page.getByLabel('V1 dc',{exact:true}).fill('1');await place('地 GND',220,420);
 await editClick('连线');for(const [a,b] of [['V1:p','R1:p'],['R1:n','R2:p'],['R2:n','G1:p'],['V1:n','G1:p']]){await page.locator('[data-pin="'+a+'"]').click();await page.locator('[data-pin="'+b+'"]').click();}
 check((await saved()).wires.length===4,'Connections missing');await page.getByLabel('分析类型',{exact:true}).selectOption('op');await quick();await page.locator('.sch-result-heading').getByText(/OP ·/).waitFor();check((await page.locator('.sch-op-table').innerText()).includes('0.50000 V'),'Divider does not equal 0.5V');
 await editClick('选择 / 拖动');await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/drawn-divider.png'});return{devices:4,wires:4,op:await (async()=>{await wb.raw();return page.locator('.sch-op-table').innerText();})()};`);
 await step('DC and AC settings run real analyses, stale marking and source validation', `
 await choose('CMOS 反相器');await quick();await page.locator('.sch-result-heading').getByText(/DC · 181/).waitFor();
 await choose('MOS 共源放大器');await wb.raw();check((await page.locator('.sch-warning').innerText()).includes('上次运行'),'Stale result not marked');await quick();await page.locator('.sch-result-heading').getByText(/AC ·/).waitFor();await probePlot();check(await page.getByRole('img',{name:'AC 节点电压幅度',exact:true}).count()===1,'AC magnitude missing');check(await page.getByRole('img',{name:'AC 节点电压相位',exact:true}).count()===1,'AC phase missing');
 await drawing();await page.locator('[data-device="VIN"] .sch-device-hit').click();await page.getByLabel('VIN ac',{exact:true}).fill('0');check(await page.getByRole('button',{name:'运行快捷仿真',exact:true}).isDisabled(),'AC without excitation not blocked');await page.getByLabel('VIN ac',{exact:true}).fill('1');
 await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/mos-ac-desktop.png'});return{dcPoints:181,acMagnitudeAndPhase:true,noAcSourceBlocked:true};`);
 await step('Manual route corners, segment stretch and undo preserve electrical results', `
 await choose('RC 低通 / 阶跃');await editClick('选择 / 拖动');
 const canvas=page.locator('.sch-canvas');await wb.editor();await canvas.scrollIntoViewIfNeeded();
 const clickAt=async(x,y)=>{const p=await canvas.evaluate((e,q)=>{const p=new DOMPoint(q[0],q[1]).matrixTransform(e.getScreenCTM());return{x:p.x,y:p.y};},[x,y]);await page.mouse.click(p.x,p.y);};
 await clickAt(330,180);await page.getByRole('button',{name:'删除这条连接',exact:true}).click();
 await editClick('连线');await page.locator('[data-pin="V1:p"]').click();await clickAt(300,100);await clickAt(380,100);await page.locator('[data-pin="R1:n"]').click();
 const manual=await saved(),w=manual.wires.at(-1);check(w.points?.length>=3,'Manual corner clicks not saved');
 await quick();await page.locator('.sch-result-heading').getByText(/TRAN ·/).waitFor();await editClick('选择 / 拖动');await wb.editor();await canvas.scrollIntoViewIfNeeded();await clickAt(340,100);
 const handle=page.locator('[data-wire-segment="'+w.id+':2"]');const box=await handle.boundingBox();check(!!box,'No segment handle');await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y+box.height/2+28,{steps:5});await page.mouse.up();
 const stretched=await saved();check(canonical(stretched.wires)!==canonical(manual.wires),'Segment not stretched');check(canonical(stretched.wires.at(-1).a)===canonical(w.a),'Wire endpoint changed');check(!await page.locator('.sch-warning').count(),'Geometry invalidated electrical result');
 const corner=page.locator('[data-wire-corner]').nth(1),cb=await corner.boundingBox();await page.mouse.move(cb.x+cb.width/2,cb.y+cb.height/2);await page.mouse.down();await page.mouse.move(cb.x+cb.width/2+24,cb.y+cb.height/2-24,{steps:5});await page.mouse.up();const moved=await saved();check(canonical(moved.wires)!==canonical(stretched.wires),'Corner not moved');
 await page.getByRole('button',{name:'撤销',exact:true}).click();check(canonical((await saved()).wires)===canonical(stretched.wires),'Corner undo failed');await page.getByRole('button',{name:'重做',exact:true}).click();await page.screenshot({path:artifacts+'/manual-routing.png'});return{manualPoints:w.points.length,segmentDrag:true,cornerDrag:true,electricalResultStillValid:true};`);
 await step('Wire labels, distant same-name pin labels and explicit T branches', `
 const canvas=page.locator('.sch-canvas');await wb.editor();await canvas.scrollIntoViewIfNeeded();await fillLabel('OUT');await editClick('放置 Label L');await page.locator('[data-pin="C1:p"]').click();check((await saved()).labels.some(l=>l.name==='OUT'),'Pin Label missing');
 const g=await saved(),manual=g.wires.at(-1),path=page.locator('[data-wire="'+manual.id+'"] .sch-wire-line');const p=await path.evaluate(e=>{const p=e.getPointAtLength(e.getTotalLength()*.45).matrixTransform(e.getScreenCTM());return{x:p.x,y:p.y};});await editClick('选择 / 拖动');await page.mouse.click(p.x,p.y);await page.getByRole('button',{name:'删除这条连接',exact:true}).click();
 await fillLabel('VIN');for(const pin of ['V1:p','R1:n']){await editClick('放置 Label L');await page.locator('[data-pin="'+pin+'"]').click();}
 await quick();await page.locator('.sch-warning').waitFor({state:'detached'});await page.locator('.sch-result-heading').getByText(/TRAN ·/).waitFor();check((await page.locator('.sch-op-table').innerText()).includes('OUT'),'Named SPICE node missing');check(!await page.locator('.sch-error').count(),'Labeled circuit invalid');
 await fillLabel('RETURN');await editClick('放置 Label L');const groundWire=page.locator('[data-wire="w3"] .sch-wire-line');const gp=await groundWire.evaluate(e=>{const p=e.getPointAtLength(e.getTotalLength()*.25).matrixTransform(e.getScreenCTM());return{x:p.x,y:p.y};});await page.mouse.click(gp.x,gp.y);check((await saved()).labels.some(l=>l.name==='RETURN'&&l.wire==='w3'),'Wire label not bound');
 await editClick('连线');await page.locator('[data-pin="G1:p"]').click();await page.mouse.click(gp.x,gp.y);await editClick('选择 / 拖动');const branched=await saved();check(branched.devices.some(d=>d.kind==='J'),'Wire click did not create explicit T junction');check(branched.labels.some(l=>l.name==='RETURN'),'Branch lost Label');
 const label=page.locator('[data-label]').first(),box=await label.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+30,box.y+box.height/2-25,{steps:5});await page.mouse.up();check((await saved()).labels.some(l=>l.dx!==12||l.dy!==-16),'Label text not movable');
 await page.getByLabel('选中 Label 名称',{exact:true}).fill('OUT_EDIT');check((await saved()).labels.some(l=>l.name==='OUT_EDIT'),'Label rename failed');await page.getByRole('button',{name:'撤销',exact:true}).click();check(!(await saved()).labels.some(l=>l.name==='OUT_EDIT'),'Label rename undo failed');
 await canvas.focus();await page.keyboard.press('w');check(await page.getByRole('button',{name:'连线',exact:true}).getAttribute('aria-pressed')==='true','W shortcut failed');await page.keyboard.press('Escape');await page.keyboard.press('l');check(await page.getByRole('button',{name:'放置 Label L',exact:true}).getAttribute('aria-pressed')==='true','L shortcut failed');await page.keyboard.press('Escape');
 await page.screenshot({path:artifacts+'/network-labels.png'});return{namedNodes:true,distantLabelConnection:true,wireLabel:true,tBranch:true,labelDrag:true};`);
 await step('Three new beginner circuits and SC actual charge-transfer table', `
 await choose('NMOS 电流镜');await quick();await page.locator('.sch-result-heading').getByText(/DC · 161/).waitFor();
 await choose('五管 OTA · 差分转单端');await quick();await page.locator('.sch-result-heading').getByText(/AC ·/).waitFor();check(await page.locator('.sch-example-guide').getByText(/差分输入为 1 V/).count()===1,'Missing differential input explanation');await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/five-mos-ota.png'});
 await choose('开关电容积分器 · 两相时钟');await quick();await page.locator('.sch-charge-check tbody tr').first().waitFor();check(await page.locator('.sch-charge-check tbody tr').count()===8,'SC sample count mismatch');check((await page.locator('.sch-charge-check').innerText()).includes('-5.000'),'SC ideal transfer missing');check((await page.locator('.sch-charge-check').innerText()).includes('-4.6'),'SC measured transfer missing');await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/sc-integrator-schematic.png'});await wb.raw();await page.locator('.sch-results').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await page.screenshot({path:artifacts+'/sc-integrator-waveform.png'});return{examples:3,scSamples:8,idealMv:-5,measuredMv:'approximately -4.65'};`);
 await step('SC OTA symbol exposes six ports and its original five-MOS implementation', `
 check(await page.locator('[data-device="XOTA1"]').count()===1,'SC OTA not encapsulated');check(await page.locator('[data-device="MN1"]').count()===0,'SC still draws flat OTA');await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await drawing();await page.locator('[data-device="XOTA1"] .sch-device-hit').dblclick();await page.getByRole('region',{name:'层次原位编辑'}).waitFor();check(await page.locator('.wb-edit-port').count()===6,'Editable port mapping missing');await page.getByRole('button',{name:'返回上层',exact:true}).click();await page.getByRole('button',{name:'查看子电路内部',exact:true}).click();const dialog=page.getByRole('dialog',{name:'子电路库',exact:true});await dialog.waitFor();await dialog.getByRole('img',{name:'OTA5 内部原理图',exact:true}).waitFor();await dialog.getByText('端口映射与引用影响',{exact:true}).click();check((await dialog.locator('.sch-cell-port-list').innerText()).includes('VSS'),'No explicit VSS');const dl=page.waitForEvent('download');await dialog.getByRole('button',{name:'导出此单元及依赖',exact:true}).click();await(await dl).saveAs(artifacts+'/ota5-library.json');await page.screenshot({path:artifacts+'/ota5-library.png'});await page.keyboard.press('Escape');return{symbol:'XOTA1',ports:6,internalMOS:5,libraryExport:true};`);
 await step('Hierarchy edits on the canvas preserve exact view, circuit isolation and real MOS operating points', `
 await page.setViewportSize({width:1540,height:1000});await choose('双 OTA 开关电容积分器 · 实例对照');
 const button=name=>page.getByRole('button',{name,exact:true}),canvas=page.locator('.sch-canvas'),device=id=>page.locator('[data-device="'+id+'"] .sch-device-hit');
 const solve=async()=>{const got=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await wb.editor();await button('运行快捷仿真').click();const res=await got;check(res.ok(),'Real solver failed');const result=await res.json();await page.waitForFunction(()=>!document.querySelector('[aria-label="运行快捷仿真"]')?.disabled);return result;};
 const before=await saved(),base=await solve();
 await device('XOTA1').scrollIntoViewIfNeeded();const box=await device('XOTA1').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,-65);
 const view=await canvas.getAttribute('viewBox'),bar=page.getByRole('region',{name:'层次原位编辑'});
 page.enterCount=0;const enter=async()=>{page.auditStage='hierarchy-enter-'+(++page.enterCount);const close=page.getByRole('button',{name:'关闭 MOS 工作点',exact:true});if(await close.isVisible())await close.click();const entryBefore={box:await device('XOTA1').boundingBox(),scroll:await page.evaluate(()=>scrollY),view:await canvas.getAttribute('viewBox')};await device('XOTA1').dblclick();await bar.waitFor({timeout:4000}).catch(async()=>{throw Error(page.auditStage+' '+JSON.stringify({before:entryBefore,after:{box:await device('XOTA1').boundingBox(),scroll:await page.evaluate(()=>scrollY),view:await canvas.getAttribute('viewBox')}})+' '+(await page.locator('.sch-notice').allTextContents()).join(' / '));});};
 const width=page.getByLabel('MN1 w',{exact:true});await enter();await device('MN1').click();await width.fill('42u');
 await button('返回上层').click();await button('继续编辑').click();check(await width.inputValue()==='42u','Canceled discard lost draft');
 await button('保存并返回…').click();await button('保存并返回上层（1 个实例）').click();await bar.waitFor({state:'detached'});
 const single=await saved(),instance=(g,id)=>g.devices.find(d=>d.id===id);
 check(await canvas.getAttribute('viewBox')===view,'Parent zoom/pan changed');check(await page.locator('[data-device="XOTA1"].selected').count()===1,'Parent selection lost');
 check(instance(single,'XOTA1').cell!==instance(single,'X1').cell&&instance(single,'X1').cell===instance(before,'X1').cell,'Unselected instance changed');
 check(JSON.stringify(single.wires)===JSON.stringify(before.wires),'Top-level wires changed');await wb.tab('分析');check(!await button('运行启用分析').isDisabled(),'Test setup disconnected after hierarchy edit');await wb.editor();
 const changed=await solve(),gm=(r,path)=>r.mosOperatingPoints.find(m=>m.path===path).values.gm;
 check(gm(base,'XOTA1/MN1')!==gm(changed,'XOTA1/MN1')&&Math.abs(gm(base,'X1/MN1')-gm(changed,'X1/MN1'))<1e-12,'MOS change leaked across instances');
 await button('撤销').click();check(instance(await saved(),'XOTA1').cell===instance(before,'XOTA1').cell,'Undo failed');
 await enter();await device('MN1').click();await width.fill('39u');await button('保存并返回…').click();
 await page.getByLabel('同时更新选定的其他实例').check();await page.getByRole('checkbox',{name:new RegExp('积分器.* / X1$')}).check();await button('保存并返回上层（2 个实例）').click();await bar.waitFor({state:'detached'});
 const both=await saved();check(instance(both,'XOTA1').cell===instance(both,'X1').cell&&instance(both,'X1').instanceValues['MN5.w']==='160u','Selected scope or overrides lost');
 check(await canvas.getAttribute('viewBox')===view,'Multi-save changed viewport');
 await enter();await device('MN1').click();await width.fill('55u');await button('返回上层').click();await button('放弃修改并返回').click();check(canonical(await saved())===canonical(both),'Discard committed child changes');
 await page.reload();await canvas.waitFor();check(instance(await saved(),'XOTA1').cell===instance(both,'X1').cell,'Reload lost new revision');
 return{gmBefore:gm(base,'XOTA1/MN1'),gmAfter:gm(changed,'XOTA1/MN1'),otherGm:gm(changed,'X1/MN1'),view,single:true,multi:true,discard:true,reload:true};`);
 await step('Hierarchy saves across selected project testbenches undo together and reject broken ports', `
 const tab=await page.context().browser().newPage({viewport:{width:1440,height:960}});
 try{
  await tab.goto(origin+'/#workbench');await prepareTarget(tab);const btn=name=>tab.getByRole('button',{name,exact:true}),dev=id=>tab.locator('[data-device="'+id+'"] .sch-device-hit');
  await btn('开关电容积分器 · 两相时钟').click();await btn('工程').click();await btn('用当前电路创建工程').click();
  await btn('工程').click();await btn('将当前电路另存为单元').click();
  const read=()=>tab.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:workbench-project-v1'))),initial=await read();
  const refIds=p=>p.cells.map(c=>c.graph.devices.find(d=>d.id==='XOTA1').cell);
  await dev('XOTA1').dblclick();const bar=tab.getByRole('region',{name:'层次原位编辑'});await bar.waitFor();
  await dev('MN1').click();await targetEdit(tab,'删除');await btn('保存并返回…').click();await btn('保存并返回上层（1 个实例）').click();
  const modal=tab.getByRole('dialog',{name:'保存子电路修改'});await modal.getByRole('alert').waitFor();check(canonical(await read())===canonical(initial),'Validation partially changed the project');
  await btn('继续编辑').click();await btn('撤销').click();await dev('MN1').click();await tab.getByLabel('MN1 w',{exact:true}).fill('37u');
  await btn('保存并返回…').click();await tab.getByLabel('同时更新选定的其他实例').check();await modal.locator('input[type=checkbox]:not(:disabled)').first().check();
  await btn('保存并返回上层（2 个实例）').click();await bar.waitFor({state:'detached'});
  const edited=await read(),ids=refIds(edited);check(ids[0]===ids[1]&&ids[0]!==refIds(initial)[0],'Selected project cells did not share one revision');
  await btn('撤销').click();check(canonical(refIds(await read()))===canonical(refIds(initial)),'Multi-cell undo left a partial change');
  await btn('重做').click();check(canonical(refIds(await read()))===canonical(ids),'Multi-cell redo did not restore the revision');
  await tab.reload();await btn('工程').waitFor();check(canonical(refIds(await read()))===canonical(ids),'Project restart lost scope');
  await dev('XOTA1').dblclick();await dev('MN2').click();await tab.getByLabel('MN2 w',{exact:true}).fill('25u');await btn('保存并返回…').click();
  await tab.screenshot({path:artifacts+'/hierarchy-save.png'});await btn('继续编辑').click();await tab.locator('.sch-canvas').screenshot({path:artifacts+'/hierarchy-canvas.png'});
  return {cells:ids.length,validationAtomic:true,undo:true,redo:true,reloaded:true};
 }finally{await tab.close();}`);
 await step('Hierarchy navigation keeps intermediate edits in the parent draft and restores both viewports', `
 const child=await page.context().browser().newPage({viewport:{width:1410,height:890}});
 try{
  await child.goto(origin+'/#workbench');await prepareTarget(child);await child.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/nested-editor.json');
  const btn=name=>child.getByRole('button',{name,exact:true}),symbol=id=>child.locator('[data-device="'+id+'"] .sch-device-hit'),canvas=child.locator('.sch-canvas');
  const snap=()=>child.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-v1')));
  await symbol('XOTA1').waitFor();const original=await snap();await btn('放大画布').click();const parentView=await canvas.getAttribute('viewBox');
  await symbol('XOTA1').dblclick();await btn('缩小画布').click();const innerView=await canvas.getAttribute('viewBox');
  await symbol('INNER').dblclick();await symbol('MN1').click();await child.getByLabel('MN1 w',{exact:true}).fill('35u');
  await btn('保存并返回…').click();await btn('保存并返回上层（1 个实例）').click();await symbol('INNER').waitFor();
  check(await canvas.getAttribute('viewBox')===innerView,'Intermediate view lost');check(canonical(await snap())===canonical(original),'Uncommitted parent leaked to root');
  await btn('保存并返回…').click();await btn('保存并返回上层（1 个实例）').click();await symbol('XOTA1').waitFor();
  check(await canvas.getAttribute('viewBox')===parentView,'Root view lost');const updated=await snap(),outer=updated.definitions.find(d=>d.id===updated.devices.find(d=>d.id==='XOTA1').cell);
  check(updated.definitions.find(d=>d.id===outer.devices[0].cell).devices.find(d=>d.id==='MN1').values.w==='35u','Nested revision not retained');
  await child.setViewportSize({width:390,height:844});await symbol('XOTA1').dblclick();await symbol('INNER').dblclick();await symbol('MN1').click();
  await btn('器件属性').click();await child.getByLabel('MN1 w',{exact:true}).fill('21u');await btn('关闭属性').click();await btn('保存并返回…').click();
  await child.getByRole('dialog',{name:'保存子电路修改'}).waitFor();check(!await child.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile hierarchy overflow');await child.screenshot({path:artifacts+'/hierarchy-mobile.png'});await btn('继续编辑').click();await btn('返回上层').click();await btn('放弃修改并返回').click();await btn('返回上层').click();
  return {intermediateView:innerView,rootView:parentView,nested:true,mobile:true};
 }finally{await child.close();}`);
 await step('Hierarchy editing a new capacitor and two wires reaches the actual integrator netlist', `
 const child=await page.context().browser().newPage({viewport:{width:1500,height:960}});
 try{
  await child.goto(origin+'/#workbench');await prepareTarget(child);const btn=name=>child.getByRole('button',{name,exact:true}),pin=id=>child.locator('[data-pin="'+id+'"]');
  await btn('开关电容积分器 · 两相时钟').click();await child.locator('[data-device="XOTA1"] .sch-device-hit').dblclick();await child.getByRole('region',{name:'层次原位编辑'}).waitFor();
  const canvas=child.locator('.sch-canvas');await child.locator('.sch-palette').getByRole('button',{name:'电容',exact:true}).click();await wb.editor();await canvas.scrollIntoViewIfNeeded();
  const point=await canvas.evaluate(el=>{const b=el.viewBox.baseVal,p=new DOMPoint(b.x+b.width*.88,b.y+b.height*.77).matrixTransform(el.getScreenCTM());return{x:p.x,y:p.y};});
  await child.mouse.click(point.x,point.y);await child.getByLabel('C1 value',{exact:true}).fill('90f');await btn('连线').click();
  for(const [a,b] of [['C1:p','MN2:d'],['C1:n','MN5:s']]){await pin(a).click();await pin(b).click();}
  await btn('保存并返回…').click();await btn('保存并返回上层（1 个实例）').click();await child.locator('[data-device="XOTA1"]').waitFor();
  check(!await child.locator('[data-device="C1"]').count(),'Child capacitor appeared on the parent canvas');
  const pending=child.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await btn('运行快捷仿真').click();const response=await pending;check(response.ok(),'Edited integrator failed TRAN');
  const data=await response.json(),line=data.netlist.split(String.fromCharCode(10)).find(l=>l.startsWith('C_C1 '));
  check(line&&line.includes('P_OUT')&&line.includes('P_VSS')&&Math.abs(Number(line.split(' ').at(-1))-90e-15)<1e-27,'New capacitor terminals/value incorrect: '+line);
  return{capacitor:line,transientPoints:data.originalPoints};
 }finally{await child.close();}`);
 await step('Create a user RC cell with editable ports, then run its symbol', `
 await choose('RC 低通 / 阶跃');await wb.edit('封装子电路');const dialog=page.getByRole('dialog',{name:'封装子电路',exact:true});await dialog.getByLabel('封装选择 R1',{exact:true}).check();await dialog.getByLabel('封装选择 C1',{exact:true}).check();await dialog.getByLabel('子电路库名',{exact:true}).fill('MY_LIB');await dialog.getByLabel('子电路单元名',{exact:true}).fill('LPF_A');await dialog.getByLabel('引出 n2',{exact:true}).check();await dialog.getByLabel('端口 n1 名称',{exact:true}).fill('IN');await dialog.getByLabel('端口 n2 名称',{exact:true}).fill('OUT');await dialog.getByLabel('端口 n2 位置',{exact:true}).selectOption('right');await page.screenshot({path:artifacts+'/create-subcircuit.png'});await dialog.getByRole('button',{name:'保存子电路到库',exact:true}).click();await dialog.waitFor({state:'detached'});const savedGraph=await saved();check(savedGraph.devices.some(d=>d.kind==='X'&&d.id==='X1'),'No user symbol');check(!savedGraph.devices.some(d=>d.kind==='R'||d.kind==='C'),'Selected components not replaced');check(savedGraph.definitions.some(d=>d.name==='LPF_A'&&d.ports.length===3),'Definition not embedded');await quick();await page.locator('.sch-warning').waitFor({state:'detached'});check(!await page.locator('.sch-error').count(),'User cell simulation error');await wb.edit('子电路库');const manager=page.getByRole('dialog',{name:'子电路库',exact:true});await manager.getByRole('button',{name:new RegExp('MY_LIB/LPF_A')}).click();const dl=page.waitForEvent('download');await manager.getByRole('button',{name:'导出整个库',exact:true}).click();await(await dl).saveAs(artifacts+'/user-library.json');await page.keyboard.press('Escape');return{created:'MY_LIB/LPF_A',ports:3,simulation:true};`);
 await step('Place another user symbol, wire it, and wrap it into a nested cell', `
 await choose('LPF_A · 3 端');const canvas=page.locator('.sch-canvas');await wb.editor();await canvas.scrollIntoViewIfNeeded();const p=await canvas.evaluate(e=>{const v=e.viewBox.baseVal,p=new DOMPoint(v.x+v.width*.8,v.y+v.height*.8).matrixTransform(e.getScreenCTM()),r=e.getBoundingClientRect();return{x:p.x-r.left,y:p.y-r.top};});await canvas.click({position:p});check((await saved()).devices.some(d=>d.id==='X2'),'Reusable cell placement failed');await editClick('适配');await editClick('连线');for(const [a,b]of [['X2:IN','V1:p'],['X2:VSS','G1:p']]){await page.locator('[data-pin="'+a+'"]').click();await page.locator('[data-pin="'+b+'"]').click();}await fillLabel('OUT_B');await editClick('放置 Label L');await page.locator('[data-pin="X2:OUT"]').click();await quick();await page.locator('.sch-warning').waitFor({state:'detached'});check((await page.locator('.sch-op-table').innerText()).includes('OUT_B'),'Second symbol did not simulate');await wb.edit('封装子电路');const dialog=page.getByRole('dialog',{name:'封装子电路',exact:true});await dialog.getByRole('button',{name:'清空',exact:true}).click();await dialog.getByLabel('封装选择 X2',{exact:true}).check();await dialog.getByLabel('子电路单元名',{exact:true}).fill('LPF_WRAP');await dialog.getByRole('button',{name:'保存子电路到库',exact:true}).click();await dialog.waitFor({state:'detached'});const g=await saved();check(g.definitions.some(d=>d.name==='LPF_WRAP'&&d.devices.some(x=>x.kind==='X')),'Nested definition missing');await quick();await page.locator('.sch-warning').waitFor({state:'detached'});check(!await page.locator('.sch-error').count(),'Nested symbol failed');return{instances:2,nested:true,simulation:true};`);
 await step('Library persists, imports round trip, and internal-copy editing can be undone', `
 await page.reload();await page.locator('.sch-canvas').waitFor();await wb.library();await wb.properties();check(await page.getByRole('button',{name:'LPF_WRAP · 3 端',exact:true}).count()===1,'Library lost on reload');await wb.edit('子电路库');const dialog=page.getByRole('dialog',{name:'子电路库',exact:true});const dl=page.waitForEvent('download');await dialog.getByRole('button',{name:'导出整个库',exact:true}).click();await(await dl).saveAs(artifacts+'/nested-library.json');const beforeLib=await page.evaluate(()=>localStorage.getItem('signal-lab:subcircuit-library-v1'));await dialog.getByLabel('子电路库文件',{exact:true}).setInputFiles(artifacts+'/invalid-library.json');await dialog.getByRole('alert').waitFor();check(await dialog.getByRole('alert').count()===1,'Invalid library not rejected');check(await page.evaluate(()=>localStorage.getItem('signal-lab:subcircuit-library-v1'))===beforeLib,'Invalid import changed library');await dialog.getByLabel('子电路库文件',{exact:true}).setInputFiles(artifacts+'/nested-library.json');await dialog.getByRole('status').filter({hasText:'已导入'}).waitFor();check(!await dialog.getByRole('alert').count(),'Library round trip rejected');await dialog.getByRole('button',{name:new RegExp('MY_LIB/LPF_A')}).click();const before=await saved();await dialog.getByRole('button',{name:'载入内部电路副本',exact:true}).click();await dialog.waitFor({state:'detached'});check((await saved()).devices.some(d=>d.id==='R1'),'Internal copy not loaded');await page.getByRole('button',{name:'撤销',exact:true}).click();check(canonical(await saved())===canonical(before),'Internal-copy undo lost parent');return{reload:true,libraryRoundTrip:true,editableCopy:true,undo:true};`);
 await step('Export, invalid import protection, reload and course navigation', `
 const before=await saved();const downloading=page.waitForEvent('download');await fileClick('导出电路');const file=await downloading;await file.saveAs(artifacts+'/circuit.json');
 await page.reload();await page.locator('.sch-canvas').waitFor();check(JSON.stringify(await saved())===JSON.stringify(before),'Reload lost graph');
 await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/invalid-circuit.json');await page.locator('.sch-notice').filter({hasText:'不支持的电路文件版本'}).waitFor();
 check(JSON.stringify(await saved())===JSON.stringify(before),'Invalid import mutated graph');
 await fileClick('新建');await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/circuit.json');await page.locator('.sch-notice').filter({hasText:'已导入电路'}).waitFor();check(canonical(await saved())===canonical(before),'Round trip mismatch');
 await page.getByRole('link',{name:'返回课程',exact:true}).click();await page.getByRole('tab',{name:'原理讲解',exact:true}).waitFor();await page.getByRole('link',{name:'电路工作台',exact:false}).click();await page.locator('.sch-canvas').waitFor();return{roundTrip:true,reload:true,courseEntry:true};`);
 await step('Mobile layout has no horizontal page overflow', `
 await page.setViewportSize({width:390,height:844});await page.locator('.sch-canvas').waitFor();check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile horizontal overflow');await wb.editor();await page.locator('.sch-canvas').scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/workbench-mobile.png'});await wb.edit('子电路库');await page.getByRole('dialog',{name:'子电路库',exact:true}).waitFor();check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile library overflow');await page.screenshot({path:artifacts+'/library-mobile.png'});await page.keyboard.press('Escape');return{viewport:'390x844',overflow:false,libraryModal:true};`);
 await step('MOS annotations, editable nf/m, real gm and stale snapshot protection', `
 await page.setViewportSize({width:1600,height:1050});await choose('MOS 共源放大器');
 const mos=page.locator('[data-device="MN1"]');check((await mos.textContent()).includes('nf=1  m=1'),'Missing basic MOS parameters');await wb.editor();await mos.locator('.sch-device-hit').click({position:{x:35,y:32}});
 await page.getByLabel('MN1 nf',{exact:true}).fill('2');await page.getByLabel('MN1 m',{exact:true}).fill('3');check((await mos.textContent()).includes('nf=2  m=3'),'MOS annotation did not update');
 const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await quick();const data=await(await pending).json();check(data.mosOperatingPoints?.length===1,'No real MOS OP data');await wb.editor();await mos.locator('.sch-device-hit').click({position:{x:35,y:32}});
 const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.waitFor();check(!await dialog.locator('.sch-warning').count(),'Fresh result marked stale');const shown=await dialog.locator('[data-mos-metric="gm"] dd').innerText(),match=/^([0-9.]+) (µ|m|n|k)?S$/.exec(shown);check(!!match,'No gm readout');const scaled=Number(match[1])*({µ:1e-6,m:1e-3,n:1e-9,k:1e3}[match[2]]||1);check(Math.abs(scaled/data.mosOperatingPoints[0].values.gm-1)<.001,'Visible gm differs from engine');check(data.mosOperatingPoints[0].device.values.nf==='2'&&data.mosOperatingPoints[0].device.values.m==='3','SPICE snapshot lost nf/m');
 await dialog.getByRole('button',{name:'关闭 MOS 工作点'}).click();await page.getByLabel('MN1 nf',{exact:true}).fill('4');await page.getByRole('button',{name:'查看 MOS 工作点',exact:true}).click();await dialog.getByText(/电路已修改 · 上次工作点/).waitFor();check(await dialog.locator('.sch-mos-dimensions b').nth(2).innerText()==='2','Stale window did not keep old dimensions');await page.screenshot({path:artifacts+'/mos-stale.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();await page.getByLabel('MN1 nf',{exact:true}).fill('4');await page.getByLabel('MN1 w',{exact:true}).fill('5u');await page.getByRole('button',{name:'查看 MOS 工作点',exact:true}).click();await dialog.getByText(/电路已修改 · 上次工作点/).waitFor();check(await dialog.locator('.sch-mos-dimensions b').nth(2).innerText()==='2','Equivalent width lost old finger snapshot');await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();await page.getByLabel('MN1 w',{exact:true}).fill('10u');await page.getByLabel('MN1 nf',{exact:true}).fill('2');return{nf:2,m:3,gm:data.mosOperatingPoints[0].values.gm,staleSnapshot:true,equivalentWidthSnapshot:true};`);
 await step('Floating window drag, escape, keyboard opening and device move without false popup', `
 const mos=page.locator('[data-device="MN1"]');await mos.focus();await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.waitFor();const before=await saved(),head=await dialog.locator('header').boundingBox(),old=await dialog.boundingBox();await page.mouse.move(head.x+45,head.y+25);await page.mouse.down();await page.mouse.move(head.x-280,head.y+25,{steps:8});await page.mouse.up();const moved=await dialog.boundingBox();check(moved.x<old.x-200,'Window did not move');check(canonical(await saved())===canonical(before),'Window drag changed circuit');await page.keyboard.press('Escape');check(await dialog.isVisible(),'Escape closed the MOS window');await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();
 const box=await mos.locator('.sch-device-hit').boundingBox();await page.mouse.move(box.x+box.width*.35,box.y+box.height*.35);await page.mouse.down();await page.mouse.move(box.x+box.width*.35+50,box.y+box.height*.35,{steps:8});await page.mouse.up();check(!await dialog.count(),'Device drag opened popup');check((await saved()).devices.find(d=>d.id==='MN1').x!==before.devices.find(d=>d.id==='MN1').x,'Device did not move');await mos.focus();await page.keyboard.press('Enter');check(!await dialog.locator('.sch-warning').count(),'Pure placement change invalidated OP');await page.screenshot({path:artifacts+'/mos-parameters.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();return{windowDrag:true,keyboard:true,deviceDrag:true,electricalFreshness:true};`);
 await step('Click PMOS in OTA and read physical voltage/current signs', `
 await choose('五管 OTA · 差分转单端');const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await quick();const data=await(await pending).json();await drawing();await page.locator('[data-device="MP1"] .sch-device-hit').click({position:{x:35,y:32}});const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.waitFor();const mp=data.mosOperatingPoints.find(d=>d.path==='MP1');check(mp.values.id<0&&mp.values.vgs<0&&mp.values.vds<0,'Incorrect PMOS sign convention');check((await dialog.locator('[data-mos-metric="id"] dd').innerText()).startsWith('-'),'PMOS current sign not shown');check(await dialog.getByLabel('工作点 MOS 实例').locator('option').count()===5,'Missing OTA MOS choices');await page.screenshot({path:artifacts+'/pmos-operating-point.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();return{mos:5,pmos:mp.values};`);
 await step('Failed simulation preserves old MOS data with explicit failure and stale labels', `
 await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/conflict-mos.json');const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await quick();const response=await pending;check(!response.ok(),'Contradictory sources should fail');await page.locator('.sch-results [role="alert"]').waitFor();check((await page.locator('.spice-log').innerText()).includes('stdout'),'Solver log lost');await drawing();await page.locator('[data-device="MN1"] .sch-device-hit').click({position:{x:35,y:32}});const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.getByText(/最近一次仿真失败/).waitFor();await dialog.getByText(/电路已修改 · 上次工作点/).waitFor();await page.screenshot({path:artifacts+'/mos-failure.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();return{status:response.status(),oldDataLabelled:true,log:true};`);
 await step('SC subcircuit instance MOS selection, internal annotations and operating-point CSV', `
 await choose('开关电容积分器 · 两相时钟');const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');await quick();const data=await(await pending).json();check(data.mosOperatingPoints.length===5,'Missing hierarchy OP');await drawing();await page.locator('[data-device="XOTA1"] .sch-device-hit').click();const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.getByLabel('工作点 MOS 实例').selectOption('XOTA1/MP2');check((await dialog.getByRole('heading',{level:2}).innerText()).includes('XOTA1/MP2'),'Wrong instance path');const dl=page.waitForEvent('download');await dialog.getByRole('button',{name:'导出全部 MOS 工作点 CSV'}).click();await(await dl).saveAs(artifacts+'/mos-op.csv');await page.screenshot({path:artifacts+'/subcircuit-mos-op.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();await drawing();await page.locator('[data-device="XOTA1"] .sch-device-hit').dblclick();await page.getByRole('region',{name:'层次原位编辑'}).waitFor();check(await page.locator('.sch-canvas .sch-mos-annotation').count()===5,'Internal MOS dimensions missing');await page.getByRole('button',{name:'返回上层',exact:true}).click();const op=page.getByRole('dialog',{name:'MOS 工作点',exact:true});if(await op.count())await op.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();return{hierarchyPaths:data.mosOperatingPoints.map(d=>d.path),csv:true,internalParameters:true};`);
 await step('MOS popup remains inside mobile viewport and scrolls to all metrics', `
 await page.setViewportSize({width:390,height:844});await drawing();await page.locator('[data-device="XOTA1"] .sch-device-hit').click();const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true});await dialog.waitFor();const b=await dialog.boundingBox();check(b.x>=0&&b.y>=0&&b.x+b.width<=390&&b.y+b.height<=844,'Popup outside mobile viewport');check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Mobile page overflow');await page.screenshot({path:artifacts+'/mos-mobile.png'});await dialog.getByRole('button',{name:'导出全部 MOS 工作点 CSV'}).scrollIntoViewIfNeeded();check(await dialog.getByRole('button',{name:'导出全部 MOS 工作点 CSV'}).isVisible(),'Cannot reach last popup control');await page.screenshot({path:artifacts+'/mos-mobile-bottom.png'});await dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true}).click();return{viewport:'390x844',contained:true,scrollToBottom:true};`);
 await step('MOS window stays open while Escape clears a locked net', `
 await page.setViewportSize({width:1600,height:1050});
 await page.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/labeled-mos.json');
 const canvas=page.locator('.sch-canvas'),label=canvas.locator('[data-label="supply"] text'),mos=canvas.locator('[data-device="MN1"]');
 const pending=page.waitForResponse(r=>r.url().endsWith('/api/schematic')&&r.request().method()==='POST');
 await quick();
 const response=await pending;check(response.ok(),'Labeled MOS fixture failed');
 await wb.editor();await label.click();
 await canvas.locator('.sch-net-guides path').waitFor();
 await mos.press('Enter');
 const dialog=page.getByRole('dialog',{name:'MOS 工作点',exact:true}),close=dialog.getByRole('button',{name:'关闭 MOS 工作点',exact:true});
 await dialog.locator('[data-mos-metric="gm"]').waitFor();
 await close.press('Escape');
 check(await dialog.isVisible(),'Escape dismissed the focused MOS window');
 check(!await canvas.locator('.net-highlight,.sch-net-guides').count(),'Escape did not clear the locked network');
 await label.click();
 await canvas.locator('.sch-net-guides path').waitFor();
 await canvas.press('Escape');
 check(await dialog.isVisible(),'Escape on the canvas dismissed the MOS window');
 check(!await canvas.locator('.net-highlight,.sch-net-guides').count(),'Escape from canvas did not clear the locked network');
 await close.click();
 await dialog.waitFor({state:'detached'});
 return{netLockCleared:true,inspectorRetained:true,closedByButton:true};`);
 await step('Routing live previews keep branch endpoints, produce one undo and cancel cleanly', `
 const tab=await page.context().browser().newPage({viewport:{width:1510,height:960}});
 try{
  await tab.goto(origin+'/#workbench');await prepareTarget(tab);await tab.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/routing-preview.json');
  const canvas=tab.locator('.sch-canvas'),preview=canvas.locator('.sch-drag-preview');
  const read=()=>tab.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-v1')));
  const geometry=()=>canvas.locator('[data-wire]').evaluateAll(groups=>Object.fromEntries(groups.map(g=>[g.dataset.wire,g.querySelector('.sch-wire-line').getAttribute('d')])));
  const screen=(x,y)=>canvas.evaluate((s,xy)=>{const p=new DOMPoint(...xy).matrixTransform(s.getScreenCTM());return [p.x,p.y];},[x,y]);
  const begin=async(x,y,dx,dy)=>{await wb.editor();await canvas.scrollIntoViewIfNeeded();const start=await screen(x,y);await tab.mouse.move(...start);
   await tab.mouse.down();await tab.mouse.move(...await screen(x+dx,y+dy),{steps:5});
   await preview.waitFor({timeout:3000}).catch(()=>{throw Error('Missing drag preview at '+x+','+y);});};
  await canvas.locator('[data-device="J1"]').waitFor();const original=await read(),paths=await geometry();
  await begin(290,200,0,-60);
  check(await preview.locator('[data-preview-wire="left"] [data-preview-bend]').count()===2,'Expected two elbows to keep pins fixed');
  check(await preview.locator('[data-preview-arm]').count()===2,'Missing stationary branch arms');
  check(await preview.locator('[data-preview-pin="J1:p"] .sch-branch-ring').count()===1,'Missing junction marker');
  const predicted=await preview.locator('[data-preview-wire="left"] .sch-route-after').getAttribute('d');
  check(canonical(await read())===canonical(original),'Preview modified persisted drawing');
  await canvas.screenshot({path:artifacts+'/drag-segment-preview.png'});await tab.mouse.up();
  check((await geometry()).left===predicted,'Committed route differs from preview');
  const drawn=await read();check(canonical(drawn.wires.map(w=>[w.id,w.a,w.b]))===canonical(original.wires.map(w=>[w.id,w.a,w.b])),'Terminal bindings changed');
  await canvas.press('Control+z');check(canonical(await read())===canonical(original),'Segment did not undo in one step');
  await begin(400,200,80,60);check(await preview.locator('[data-preview-wire]').count()===3,'Moving junction did not preview three arms');
  check(await preview.locator('[data-preview-pin="J1:p"][data-moved=true]').count()===1,'Moving branch not marked');
  await tab.mouse.up();check(canonical(await geometry())!==canonical(paths),'Junction did not move');
  await canvas.press('Control+z');check(canonical(await read())===canonical(original),'Junction drag did not undo in one step');
  await begin(160,240,-40,60);await canvas.press('Escape');await tab.mouse.up();
  check(!await preview.count()&&canonical(await geometry())===canonical(paths),'Escape left draft geometry behind');
  await begin(160,240,40,-40);await canvas.dispatchEvent('pointercancel');await tab.mouse.up();
  check(!await preview.count()&&canonical(await read())===canonical(original),'Cancelled gesture committed');
  await canvas.press('Control+y');check((await read()).devices.find(d=>d.id==='J1').x===480,'Cancelled gesture cleared redo');
  return{previewMatchesCommit:true,threeBranchArms:true,singleUndo:true,cancelPreservesHistory:true};
 }finally{await tab.close();}`);
 await step('Routing a real SRAM cell keeps its bit lines and all other bindings after one undo', `
 const tab=await page.context().browser().newPage({viewport:{width:1500,height:900}});
 try{
  await tab.goto(origin+'/#workbench');await prepareTarget(tab);
  await tab.getByRole('button',{name:'SRAM Array · 2×2 6T 与读写辅助',exact:true}).first().click();
  const canvas=tab.locator('.sch-canvas'),symbol=canvas.locator('[data-device="XCELL00"]');
  await symbol.waitFor();
  const savedGraph=()=>tab.evaluate(()=>JSON.parse(localStorage.getItem('signal-lab:schematic-v1')));
  const original=await savedGraph(),ends=original.wires.filter(w=>w.a.device==='XCELL00'||w.b.device==='XCELL00').map(w=>w.id).sort();
  check(ends.length>=2,'Unexpected SRAM fixture');
  await wb.editor();await canvas.scrollIntoViewIfNeeded();const pt=await symbol.evaluate(g=>{const p=new DOMPoint(0,0).matrixTransform(g.getScreenCTM());return {x:p.x,y:p.y};});
  await tab.mouse.move(pt.x,pt.y);await tab.mouse.down();await tab.mouse.move(pt.x+30,pt.y-20,{steps:4});
  const changed=canvas.locator('[data-preview-wire]');await changed.first().waitFor();
  check(canonical(await changed.evaluateAll(gs=>gs.map(g=>g.dataset.previewWire).sort()))===canonical(ends),'Missing SRAM cell wire during drag');
  await tab.mouse.up();const moved=await savedGraph();check(canonical(moved.wires)===canonical(original.wires)&&canonical(moved.labels)===canonical(original.labels),'SRAM terminals or labels changed');
  check(moved.devices.find(d=>d.id==='XCELL00').x!==original.devices.find(d=>d.id==='XCELL00').x,'SRAM symbol not moved');
  await canvas.press('Control+z');check(canonical(await savedGraph())===canonical(original),'SRAM geometry did not undo');
  return{symbol:'XCELL00',previewedWires:ends.length,allBindingsPreserved:true};
 }finally{await tab.close();}`);
 await step('Routing DC check classifies and locates loose pins, undriven gates and capacitive nets', `
 const tab=await page.context().browser().newPage({viewport:{width:1400,height:900}});
 try{
  await tab.goto(origin+'/#workbench');await prepareTarget(tab);await tab.locator('.sch-filebar input[type=file]').setInputFiles(artifacts+'/dc-diagnostics.json');
  const nav=tab.locator('.sch-navigator');await nav.locator(':scope > summary').click();await nav.getByRole('button',{name:/检查标记/}).click();
  const select=async(row,pin,kind)=>{
   await row.locator('.sch-issue-link').click();
   const locator=tab.locator('[data-located=true][data-pin="'+pin+'"]');
   await locator.waitFor();check(await locator.locator('[data-check-kind="'+kind+'"]').count()===1,'Incorrect marker for '+pin);
   const centered=await locator.evaluate(g=>{const box=g.closest('svg').viewBox.baseVal,dot=g.querySelector('.sch-pin-dot');return Math.abs(box.x+box.width/2-dot.cx.baseVal.value)<1&&Math.abs(box.y+box.height/2-dot.cy.baseVal.value)<1;});
   check(centered,'Did not center '+pin);
  };
  await select(nav.locator('[data-check-type="unconnected"]').filter({hasText:'R1:p'}),'R1:p','unconnected');
  await select(nav.locator('[data-dc-kind="floating-gate"]').filter({hasText:'SENSE'}),'MN1:g','floating-gate');
  const hold=nav.locator('[data-dc-kind="capacitive-only"]').filter({hasText:'HOLD'});
  await select(hold,'C1:p','capacitive-only');await hold.locator('summary').click();
  await hold.getByRole('button',{name:'C2:p',exact:true}).click();await tab.locator('[data-pin="C2:p"][data-located=true]').waitFor();
  await tab.screenshot({path:artifacts+'/dc-path-locator.png'});
  return{unwired:true,floatingGate:true,capacitiveGround:true,centeredPins:3,alternateAnchor:true};
 }finally{await tab.close();}`);
 console.log('UI PASS ' + report.steps.length + ' scenarios; ' + artifacts);
} catch (e) { console.error(e); process.exitCode = 1; try { await command(['run-code', `async(page)=>{await page.screenshot({path:${JSON.stringify(artifacts.replaceAll('\\','/')+'/failure.png')}});return{url:page.url()};}`]); } catch {} }
finally { await command(['console','warning']).then(s=>{fs.writeFileSync(path.join(artifacts,'browser-console.txt'),s);if(/Expected length.*NaN/.test(s)){console.error('Invalid SVG coordinates in browser console');process.exitCode=1;}}).catch(()=>{});await command(['close']).catch(()=>{}); }
