import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
export function playwrightCliPath() {
 const file = process.env.PLAYWRIGHT_CLI || path.join(path.dirname(require.resolve('@playwright/cli/package.json')), 'playwright-cli.js');
 if (!fs.existsSync(file)) throw Error('Playwright CLI is missing. Run npm ci.');
 return file;
}
export function uiBrowserArgs() {
 const browser = process.env.SIGNAL_LAB_UI_BROWSER;
 if (browser && !['chrome','msedge','firefox','webkit'].includes(browser)) throw Error('SIGNAL_LAB_UI_BROWSER must be chrome, msedge, firefox or webkit. Leave unset for Chromium.');
 return ['--config=' + path.join(import.meta.dirname, 'playwright.config.json'), ...(browser ? ['--browser=' + browser] : [])];
}
// The original schematic/course suites exercise the user-supported inline
// presentation. Default popup behavior has its own result-browser UI suite.
// Seed the same persisted preference a user selects, with no product test mode.
export const prepareLegacyWorkbenchCode = `async(page)=>{
 const key='signal-lab:workbench-results-v1',preferences={version:1,autoOpen:false,placement:'inline'},origin=new URL(page.url()).origin;
 await page.addInitScript(({key,preferences,origin})=>{if(location.origin===origin)localStorage.setItem(key,JSON.stringify(preferences));},{key,preferences,origin});
 await page.evaluate(({key,preferences})=>localStorage.setItem(key,JSON.stringify(preferences)),{key,preferences});
 await page.reload();
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 if(saved?.version!==1||saved.autoOpen!==false||saved.placement!=='inline')throw Error('Inline result-browser preference was not restored');
 return {resultBrowserPreferences:saved};
}`;
export const uiWorkbenchHelpers = `
const wb = {
 view: async name => page.getByRole('navigation',{name:'工作台工具'}).getByRole('button',{name,exact:true}).click(),
 editor: async () => wb.view('原理图'),
 plot: async () => wb.view('Plot 波形'),
 raw: async () => wb.view('结果与日志'),
 library: async () => { await wb.editor(); if(!await page.locator('#workbench-library').isVisible())await page.getByRole('button',{name:'器件库',exact:true}).click(); },
 properties: async () => { await wb.editor(); if(!await page.locator('#workbench-properties').isVisible())await page.getByRole('button',{name:'属性与仿真',exact:true}).click(); },
 files: async () => { await wb.editor(); if(!await page.locator('#workbench-files').isVisible())await page.getByRole('button',{name:'文件',exact:true}).click(); },
 outputs: async () => { await wb.plot(); if(!await page.locator('#workbench-output-editor').isVisible())await page.getByRole('button',{name:/展开输出配置/}).click(); },
 tab: async name => { await wb.view('仿真设置'); await page.locator('.wb-tabs').getByRole('tab',{name,exact:true}).click(); },
 edit: async name => { await wb.editor(); const button=page.getByRole('button',{name,exact:true}); if(!await button.isVisible())await page.locator('.wb-edit-commands summary').click(); await button.click(); },
};
`;

export function readProjectBackup(file) {
 const bytes=fs.readFileSync(file);
 if(bytes[0]!==31||bytes[1]!==139)return JSON.parse(bytes.toString('utf8'));
 const unpacked=gunzipSync(bytes),end=unpacked.indexOf(10);
 const header=JSON.parse(unpacked.subarray(0,end).toString('utf8'));
 return JSON.parse(unpacked.subarray(end+1,end+1+header.projectBytes).toString('utf8'));
}
