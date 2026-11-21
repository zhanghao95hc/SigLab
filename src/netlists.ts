import { instrumentCourseMos } from './courseMos.ts';
import { validateParams } from './models.ts';
function buildmakeNetlist(id: string, raw: unknown): string {
  const p = validateParams(id, raw);
  if (id === 'intro' || id === 'sampling') {
    const tau = id === 'intro' ? p.r * p.c * 1e-9 : p.ron * p.cap * 1e-9;
    const period = id === 'sampling' ? 1e-3 / p.fs : 0;
    const acq = period * p.duty / 100;
    const end = id === 'intro' ? Math.max(6 * tau, p.measure * 1.1e-6) : acq + Math.min(period - acq, acq * .25);
    const header = id === 'intro'
      ? 'Signal Lab - RC DC / AC / step, ideal passive circuit\nVIN in 0 DC 0 AC 1 PULSE(0 ' + p.amplitude + ' 1n 1p 1p ' + (2 * end) + ' ' + (4 * end) + ')\nR1 in out ' + p.r + 'k\nC1 out 0 ' + p.c + 'p\n'
      : 'Signal Lab - switched RC sample and hold, first acquisition only\n* Ideal switch; input held at 1 V for this full-scale step test.\n* Independent always-on RC replica gives the TRACK-phase AC response.\n* No charge injection, clock feedthrough, random noise, or continuous sine tracking.\nVIN in 0 DC 1 AC 1\nVCLK clk 0 PULSE(0 1 1n 1p 1p ' + acq + ' ' + period + ')\nS1 in out clk 0 SW\nC1 out 0 ' + p.cap + 'p IC=0\n.model SW SW(RON=' + (p.ron * 1000) + ' ROFF=1e15 VT=0.5 VH=0)\nRAC in acout ' + p.ron + 'k\nCAC acout 0 ' + p.cap + 'p\n';
    const node = id === 'intro' ? 'out' : 'acout';
    return header + '.options reltol=1e-7 abstol=1e-15 vntol=1e-9 chgtol=1e-17 trtol=7\n.control\nset noaskquit\nset wr_singlescale\nset wr_vecnames\nac dec 60 10 100Meg\nlet gain_db = 20*log10(mag(v(' + node + '))+1e-30)\nlet phase_deg = 180/PI*ph(v(' + node + ')+1e-30)\nwrdata ac.dat gain_db phase_deg\ntran ' + (end / 2000) + ' ' + (end + 1.001e-9) + (id === 'sampling' ? ' 0 ' + end / 2000 + ' uic' : '') + '\nwrdata tran.dat v(in) v(out)\nquit\n.endc\n.end\n';
  }
  if (id === 'mos') return `Signal Lab - common source / long-channel LEVEL 1 educational model
VDD supply 0 1.8
VIN in 0 DC ${p.vgs} AC 1 SIN(${p.vgs} ${p.amplitude / 1000} 100k)
RD supply out ${p.rd}k
M1 out in 0 0 TEACH W=${p.width}u L=1u
CL out 0 ${p.cl}p
.model TEACH NMOS (LEVEL=1 VTO=0.45 KP=200u LAMBDA=0.04)
.control
set noaskquit
set wr_singlescale
set wr_vecnames
op
print v(out) @m1[id] @m1[gm]
ac dec 60 10 100Meg
let gain_db = 20*log10(mag(v(out))+1e-30)
let phase_deg = 180/PI*ph(v(out)+1e-30)
wrdata ac.dat gain_db phase_deg
tran 20n 20u
wrdata tran.dat v(in) v(out)
quit
.endc
.end
`;
  if (id === 'opamp') {
    const gb = p.gmb * 1e-3;
    return `Signal Lab - ${p.mode === 1 ? 'Ahuja current-buffer' : 'ordinary Miller'} compensation, linear gm-R-C MACROMODEL
* NOT transistor-level; no bias, supply, slew, noise or swing model.
* Same gm1=10uS, gm2=100uS, R1=10Meg, R2=1Meg, C1=0.5p, Co=0.5p.
* Open-loop AC at ao; unity-feedback AC/transient at out. Normalized 1V step.
VIN in 0 DC 0 AC 1 PULSE(0 1 1u 1n 1n 100u 200u)
XOPEN in 0 ao COMP
XCLOSED in out out COMP
.subckt COMP inp inm out
G1 n1 0 inp inm 10u
R1 n1 0 10Meg
C1 n1 0 0.5p
G2 out 0 n1 0 100u
R2 out 0 1Meg
CO out 0 0.5p
CL out 0 ${p.cl}p
${p.mode === 1 ? `* Finite unilateral current buffer: Rin=1/gmB, Cb=0.2p; injected current=gmB*v(nb).
CC out nb ${p.cc}p
RB nb 0 ${1 / gb}
CB nb 0 0.2p
GBUF 0 n1 nb 0 ${gb}` : `* Direct capacitor: feed-forward path produces RHP zero gm2/Cc; Rz=0.
CC n1 out ${p.cc}p`}
.ends COMP
.control
set noaskquit
set wr_singlescale
set wr_vecnames
ac dec 80 1 1G
let gain_db = 20*log10(mag(v(ao))+1e-30)
let phase_deg = 180/PI*cph(v(ao)+1e-30)
let closed_db = 20*log10(mag(v(out))+1e-30)
let closed_phase = 180/PI*cph(v(out)+1e-30)
wrdata ac.dat gain_db phase_deg closed_db closed_phase
tran 5n 51u
wrdata tran.dat v(in) v(out)
quit
.endc
.end
`;
  }
  throw new Error('SAR 系统使用行为级模型；请选择关键模拟模块进行 SPICE 验证');
}

export function makeNetlist(...args:Parameters<typeof buildmakeNetlist>){return instrumentCourseMos(buildmakeNetlist(...args),'op');}
