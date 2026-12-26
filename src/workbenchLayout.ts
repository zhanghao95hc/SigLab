export type WorkspaceLayout={version:1;density?:'compact'|'standard'|'comfortable';mode:'stack'|'split'|'schematic'|'waveforms';ratio:number;library:boolean;properties:boolean;outputsOpen:boolean;focused:boolean};
export const defaultWorkspaceLayout:WorkspaceLayout={version:1,mode:'waveforms',ratio:55,library:false,properties:false,outputsOpen:false,focused:false};
export function validateWorkspaceLayout(raw:unknown):WorkspaceLayout{
 const r=raw as WorkspaceLayout;if(!r||r.version!==1||!['stack','split','schematic','waveforms'].includes(r.mode)||typeof r.ratio!=='number'||!Number.isFinite(r.ratio)||r.ratio<35||r.ratio>65||['library','properties','outputsOpen'].some(k=>typeof r[k as keyof WorkspaceLayout]!=='boolean'))throw Error('工作区布局无效');if(r.focused!==undefined&&typeof r.focused!=='boolean')throw Error('画布专注设置无效');
 if(r.density&&!['standard','compact','comfortable'].includes(r.density))throw Error('显示密度无效');
 return{version:1,...(r.density?{density:r.density}:{}),mode:r.mode,ratio:r.ratio,library:r.library,properties:r.properties,outputsOpen:r.outputsOpen,focused:r.focused??false};
}
