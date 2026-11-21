export type FoldedCmfbMode='behavioral'|'mos';
export function validateFoldedCmfbMode(raw:unknown):FoldedCmfbMode{if(raw===undefined)return'behavioral';if(raw!=='behavioral'&&raw!=='mos')throw Error('共模放大器类型无效');return raw;}
export const mosCmfbDevices=[['MEP1','en','sense','etail','VDD','PMOS',10],['MEP2','eaout','cmref','etail','VDD','PMOS',10],['MENT','etail','vbp','VDD','VDD','PMOS',8],['MEN1','en','en','0','0','NMOS',10],['MEN2','eaout','en','0','0','NMOS',10]] as const;
