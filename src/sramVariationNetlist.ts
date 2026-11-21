import { sramEndNs } from './sram.ts';
import type { Params } from './models.ts';
import { sramTransistors } from './sramVariation.ts';
import type { VariationCase } from './sramVariation.ts';

const n = (value: number) => Number(value.toPrecision(11)).toString();

export function makeVariationNetlist(params: Params, condition: VariationCase) {
  const { vdd, tempC, corner, shifts } = condition;
  const devices = sramTransistors.map((id, i) => {
    const pmos = id.startsWith('MP');
    const speed = corner[pmos ? 1 : 0]; // first letter N, second P
    const fast = speed === 'F' ? 1 : speed === 'S' ? -1 : 0;
    const vt = Math.max(.12, .4 - .045 * fast + shifts[id].vtMv / 1000);
    const kp = (pmos ? 100 : 200) * (1 + .22 * fast) * shifts[id].betaScale;
    const w = pmos ? params.pu : id.startsWith('MN') ? params.pd : params.pg;
    return { model: 'DEV' + i, pmos, vt, kp, w };
  });
  const thermal = .00008617333 * (273.15 + tempC);
  const dcStep = vdd / 320;
  function mos(index: number, id: string, drain: string, gate: string, source: string, bulk: string, leakage = false) {
    const d = devices[index];
    const main = `M${id} ${drain} ${gate} ${source} ${bulk} ${d.model} W=${d.w}u L=1u`;
    if (!leakage) return main;
    const diff = `v(${drain},${source})`;
    const dv = d.pmos ? `max(v(${drain}),v(${source}))-v(${gate})` : `v(${gate})-min(v(${drain}),v(${source}))`;
    const vtAtT = n(d.vt - .0008 * (tempC - 27));
    return main + `\nB${id} ${drain} ${source} I={v(leak_en)*${n(8e-6 * d.w)}*sgn(${diff})*exp(min(0,(${dv}-${vtAtT})/${n(1.5 * thermal)}))*(1-exp(-abs(${diff})/${n(thermal)}))}`;
  }
  function cell(id: string, supply: string, wl: string, bl: string, br: string, hold = false) {
    const q = id + 'q', b = id + 'b';
    return [
      mos(0, id + 'pq', q, b, supply, supply, hold), mos(1, id + 'nq', q, b, '0', '0', hold),
      mos(2, id + 'pb', b, q, supply, supply, hold), mos(3, id + 'nb', b, q, '0', '0', hold),
      mos(4, id + 'al', bl, wl, q, '0', hold), mos(5, id + 'ar', br, wl, b, '0', hold),
    ].join('\n');
  }
  const seed = (id: string, bit: number, directive = '.nodeset') => `${directive} v(${id}q)=${bit * vdd} v(${id}b)=${(1 - bit) * vdd}`;
  const isolatedCap = (id: string, bit: number) => `C${id}q ${id}q 0 10f\nC${id}b ${id}b 0 10f\n${seed(id, bit, '.ic')}`;
  const tranIds = ['r0', 'r1', 'w0', 'w1'];
  const time = (value: number) => n(value) + 'n';
  const end = sramEndNs(params);
  const transient = tranIds.map((id, i) => {
    const initial = i % 2, bl = id + 'l', br = id + 'r';
    return [
      cell(id, 'vdd', 'wl', bl, br),
      `C${id}q ${id}q 0 10f\nC${id}b ${id}b 0 10f\nC${bl} ${bl} 0 ${params.cbl}f\nC${br} ${br} 0 ${params.cbl}f`,
      `S${bl}p ${bl} vdd pre 0 PERI\nS${br}p ${br} vdd pre 0 PERI\nS${id}eq ${bl} ${br} pre 0 PERI`,
      ...(i >= 2 ? [`S${bl}w ${bl} ${initial ? '0' : 'vdd'} we 0 PERI\nS${br}w ${br} ${initial ? 'vdd' : '0'} we 0 PERI`] : []),
      seed(id, initial, '.ic') + ` v(${bl})=${vdd} v(${br})=${vdd}`,
    ].join('\n');
  }).join('\n');
  const vtc = ['hq', 'hb', 'rq', 'rb'].map((id, i) => {
    const side = i % 2;
    return [mos(2 * side, id + 'p', id, 'test', 'vdd', 'vdd'), mos(2 * side + 1, id + 'n', id, 'test', '0', '0'),
      ...(i >= 2 ? [mos(4 + side, id + 'a', 'vdd', 'vdd', id, '0')] : [])].join('\n');
  }).join('\n');
  const models = devices.map(d => `.model ${d.model} ${d.pmos ? 'PMOS' : 'NMOS'}(LEVEL=1 VTO=${n((d.pmos ? -1 : 1) * d.vt)} KP=${n(d.kp)}u LAMBDA=.02 GAMMA=0 TNOM=27)`).join('\n');
  return `Signal Lab 6T SRAM variability bench
* ${condition.name} | VDD=${vdd} V | temperature=${tempC} C
* Four isolated transient fixtures: read Q=0/1 and opposite writes.
* Dual-sided hold and read VTC replicas, two static write-trip fixtures,
* and two standalone hold leakage fixtures with explicit teaching subthreshold sources.
.temp ${tempC}
.options reltol=1e-6 abstol=1e-15 vntol=1e-9 gmin=1e-15 itl1=300 itl2=300
${models}
.model PERI SW(RON=50 ROFF=1e15 VT=${vdd / 2} VH=0)
VDD vdd 0 ${vdd}
VWL wl 0 PWL(0 0 1n 0 1.02n ${vdd} ${time(1.02 + params.pulse)} ${vdd} ${time(1.04 + params.pulse)} 0)
VPRE pre 0 PWL(0 ${vdd} .78n ${vdd} .8n 0)
VWE we 0 PWL(0 0 .88n 0 .9n ${vdd} ${time(1.14 + params.pulse)} ${vdd} ${time(1.16 + params.pulse)} 0)
VTEST test 0 0
* Before lowering the write bitline, start from hold and raise WL at precharged BL/BLB.
VWT wt 0 0
BWLOW wlow 0 V={max(0,${n(vdd)}-max(0,v(wt)-${n(3 * dcStep)}))}
BWWL wwl 0 V={${n(vdd)}*min(1,max(0,(v(wt)-${n(dcStep)})/${n(2 * dcStep)}))}
BWSEED wseed 0 V={${n(vdd)}*(v(wt)<${n(dcStep / 2)})}
ST0Q t0q 0 wseed 0 PERI
ST0B t0b vdd wseed 0 PERI
ST1Q t1q vdd wseed 0 PERI
ST1B t1b 0 wseed 0 PERI
VLEAK leak_en 0 0
VH0 vh0 0 ${vdd}
VH1 vh1 0 ${vdd}
${transient}
${vtc}
${cell('t0', 'vdd', 'wwl', 'vdd', 'wlow')}
${cell('t1', 'vdd', 'wwl', 'wlow', 'vdd')}
${seed('t0', 0)}
${seed('t1', 1)}
${isolatedCap('t0', 0)}
${isolatedCap('t1', 1)}
${cell('h0', 'vh0', '0', 'vh0', 'vh0', true)}
${cell('h1', 'vh1', '0', 'vh1', 'vh1', true)}
${seed('h0', 0)}
${seed('h1', 1)}
${isolatedCap('h0', 0)}
${isolatedCap('h1', 1)}
.control
set noaskquit
set wr_singlescale
set wr_vecnames
set numdgt=10
dc VTEST 0 ${n(vdd)} ${n(dcStep)}
wrdata vtc.dat v(hq) v(hb) v(rq) v(rb)
dc VWT 0 ${n(vdd + 3 * dcStep)} ${n(dcStep)}
wrdata write.dat v(wlow) v(t0q) v(t0b) v(t1q) v(t1b)
alter VLEAK 1
tran 2p ${time(end)} 0 2p uic
wrdata tran.dat v(wl) v(pre) ${tranIds.map(id => ['q','b','l','r'].map(pin => `v(${id}${pin})`).join(' ')).join(' ')}
wrdata hold.dat i(VH0) i(VH1) v(h0q) v(h0b) v(h1q) v(h1b)
quit
.endc
.end
`;
}
