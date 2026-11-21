import type { Params } from './models.ts';
import { defaultAnalysis, newDevice, pins, validateSchematic } from './schematic.ts';
import type { DeviceKind, Schematic } from './schematic.ts';
import { foldedBias, foldedDevices } from './folded.ts';
import { foldedDefaults } from './foldedSchema.ts';
import { mosCmfbDevices } from './foldedMosCmfb.ts';
import { defaultExperiment } from './workbenchExperiment.ts';
import { defaultOutput } from './workbenchWaveforms.ts';

export function foldedWorkbenchExample(offset=false,params:Params=foldedDefaults):Schematic{
 const g:Schematic={format:'signal-lab-schematic',version:3,title:offset?'Folded-Cascode · Offset 蒙特卡洛':'全差分 Folded-Cascode · AC',devices:[],wires:[],labels:[],definitions:[],temperatureC:27,analysis:{...defaultAnalysis,kind:offset?'dc':'ac',source:'VOS',start:offset?'-20m':'1',stop:offset?'20m':'100meg',step:'50u',points:'40'}};
 const add=(kind:DeviceKind,id:string,x:number,y:number,nets:Record<string,string>,values:Record<string,string>={},rotation=0)=>{const d=newDevice(kind,id,x,y);d.rotation=rotation;Object.assign(d.values,values);g.devices.push(d);for(const p of pins(d)){const name=nets[p.pin];if(!name)throw Error('Missing example pin '+id+':'+p.pin);g.labels!.push({id:'fc_l'+g.labels!.length,name,anchor:{device:id,pin:p.pin},dx:p.x<d.x?-name.length*7-16:12,dy:p.y>d.y?22:-12});}};
 const b=foldedBias(params);
 for(const d of foldedDevices(params)){const coreX=d.id.endsWith('L')?500:d.id.endsWith('R')?1260:d.id==='M1'?760:d.id==='M2'?1000:880,coreY=d.id.startsWith('MPB')?100:d.id.startsWith('MPC')?300:d.id.startsWith('MNC')?500:d.id.startsWith('MNS')?700:d.id==='MT'?660:280;
  add(d.type,d.id,coreX,coreY,{d:d.d.toUpperCase(),g:d.g.toUpperCase(),s:d.s==='VSS'?'0':d.s.toUpperCase(),b:d.type==='PMOS'?'VDD':'0'},{w:String(Number((d.w*(d.type==='PMOS'?100/90:1)).toPrecision(9)))+'u',l:'1u'},d.type==='PMOS'?180:0);
 }
 // The error amplifier is five actual MOS devices; RLOAD provides its finite transimpedance.
 for(const [i,[id,dr,ga,so,bulk,type,w]]of mosCmfbDevices.entries())add(type,id,1640+(i%3)*240,200+Math.floor(i/3)*260,{d:dr==='eaout'?'VBN':dr.toUpperCase(),g:ga.toUpperCase(),s:so.toUpperCase(),b:bulk.toUpperCase()},{w:w+'u',l:'1u'},type==='PMOS'?180:0);
 const biases:[string,string,number][]=[['VDD','VDD',params.vdd],['VBT','VBT',b.vbt],['VBP','VBP',b.vbp],['VBPC','VBPC',b.vbpc],['VBNC','VBNC',b.vbnc],['VBN0','VBN0',b.vbn],['VICM','ICM',params.vcm],['VCMREF','CMREF',params.cmref]];
 biases.forEach(([id,net,value],i)=>add('V',id,160+(i%5)*380,960+Math.floor(i/5)*180,{p:net,n:'0'},{dc:String(Number(value.toPrecision(10)))}));
 add('V','VOS',160,280,{p:'VIP',n:'VIN'},{dc:'0',ac:'1'});
 add('R','RBIP',160,480,{p:'VIP',n:'ICM'},{value:'10meg'});add('R','RBIN',160,660,{p:'VIN',n:'ICM'},{value:'10meg'});
 add('R','RSP',600,840,{p:'OUTP',n:'SENSE'},{value:String(params.rsense*1000)},90);add('R','RSN',1100,840,{p:'OUTN',n:'SENSE'},{value:String(params.rsense*1000)},90);
 add('R','RLOAD',1640,740,{p:'VBN',n:'VBN0'},{value:String(790.569415*(params.cmgain/.1)*(.2/params.ov))});add('C','CEA',1880,740,{p:'VBN',n:'0'},{value:String(20e-12*(params.ov/.2)*(.1/params.cmgain)*(10000/params.cmpole))});
 add('C','CLP',1420,400,{p:'OUTP',n:'0'},{value:params.cl+'p'});add('C','CLN',340,400,{p:'OUTN',n:'0'},{value:params.cl+'p'});add('C','CSENSE',1420,820,{p:'SENSE',n:'0'},{value:params.csense+'p'});
 add('GND','G1',2280,1080,{p:'0'});
 // Vertical branches are wired explicitly; their repeated labels carry the other named nets.
 for(const side of ['L','R'])for(const [a,ap,bp,bpin]of [[`MPB${side}`,'d',`MPC${side}`,'s'],[`MPC${side}`,'d',`MNC${side}`,'d'],[`MNC${side}`,'s',`MNS${side}`,'d']])g.wires.push({id:'fc_w'+g.wires.length,a:{device:a,pin:ap},b:{device:bp,pin:bpin}});
 return validateSchematic(g);
}
export function foldedWorkbenchSetup(graph:Schematic,offset=false){
 const s=defaultExperiment(graph);s.analyses=s.analyses.map(a=>a.analysis.kind==='dc'?{...a,analysis:{...a.analysis,source:'VOS',start:'-20m',stop:'20m',step:'50u'}}:a);
 if(!offset){s.outputs=[{...defaultOutput('OUTP','fc-gain'),label:'全差分电压增益',kind:'gain',negative:'OUTN',reference:'VIP,VIN',display:'db',measure:'bandwidth'}];return s;}
 s.version=2;s.outputs=[{...defaultOutput('OUTP','fc-offset'),label:'输入失调 VOS（输出差分零点）',negative:'OUTN',display:'real',measure:'zero',lower:'-5m',upper:'5m'}];
 s.monteCarlo={version:1,enabled:true,count:50,seed:7,rules:[{id:'fc-input-M1',target:'M1',parameter:'vto',distribution:'normal',scope:'local',spread:'3m'},{id:'fc-input-M2',target:'M2',parameter:'vto',distribution:'normal',scope:'local',spread:'3m'}],assignments:[{outputId:'fc-offset',analysis:'dc'}]};return s;
}
