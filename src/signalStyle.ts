import type { OutputSpec } from './workbenchExperiment.ts';

export const signalPalette={
 input:'#64ead4',output:'#ffb073',positive:'#86c4ff',negative:'#ff94bd',
 differential:'#c4a4ff',clock:'#f8d66c',supply:'#ff858d',reference:'#c0ccdf',
};
const auxiliary=['#78d9eb','#92db96','#90b5ff','#dfb5ea','#f39f88','#aecb7e'];
export function signalStyle(name:string,negative?:string) {
 const n=name.trim().toUpperCase();
 const role=negative&&negative!=='0'?'differential':
  /^(VDD|VSS|VCC|GND|CVDD|AVDD|DVDD|VPOWER|SUPPLY)/.test(n)?'supply':
  /^(REF|VREF|IDEAL|VCMREF)/.test(n)?'reference':
  /^(CLK|CLOCK|PHI|Φ|WLP?|SAE|CAP|PREB?|WE|WSTB|READ|CK|RST|SAMPLE)\d*B?$/.test(n)?'clock':
  n==='VIN'?'input':
  /^(V?(?:IN|OUT)|VI|VO|I|S?BL|Q|SA|SENSE)[_+-]?(?:N|B|M|-)\d*$/.test(n)?'negative':
  /^(?:V?(?:IN|OUT)|VI|VO|I|SENSE)_?[P+]\d*$|^(?:S?BL|Q|SA)\d*$/.test(n)?'positive':
  /^(VIN|IN|INPUT|VSIG|DIN|D|SRC|V1)\d*$/.test(n)?'input':
  /^(VOUT|OUT|OUTPUT|DOUT|HOLD|Y)\d*$/.test(n)?'output':null;
 let hash=0;
 for(const char of n)hash=(hash*31+char.charCodeAt(0))>>>0;
 const color=role?signalPalette[role]:auxiliary[hash%auxiliary.length];
 const dash=role==='reference'?'8 5':role==='negative'?'10 3':role==='clock'?
  (['CLK','PREB','WL0','PHI1','Φ1'].includes(n)?undefined:n==='WLP'?'9 3':n==='SAE'?'3 3':n==='WEN'?'12 3 2 3':['5 3','10 3 2 3','2 3'][hash%3]):undefined;
 return {color,dash,role};
}
export function outputStyle(o:OutputSpec){
 return signalStyle(o.positive,o.negative);
}
export function formulaStyle(formula:string){
 const match=formula.match(/[VI]\(\s*([^,\s)]+)(?:\s*,\s*([^\s)]+))?/i);
 return signalStyle(match?.[1]??formula,/\)\s*-\s*[VI]\s*\(/i.test(formula)?'diff':match?.[2]);
}
