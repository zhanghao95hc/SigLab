export const resultBrowserSettingsKey='workbench-results-v1';
export type ResultBrowserSettings={version:1;autoOpen:boolean;placement:'popup'|'inline'};
export const defaultResultBrowserSettings:ResultBrowserSettings={version:1,autoOpen:true,placement:'popup'};
export function validateResultBrowserSettings(raw:unknown):ResultBrowserSettings{
 const r=raw as ResultBrowserSettings;
 if(!r||r.version!==1||typeof r.autoOpen!=='boolean'||!['popup','inline'].includes(r.placement))throw Error('结果窗口设置无效');
 return {version:1,autoOpen:r.autoOpen,placement:r.placement};
}
