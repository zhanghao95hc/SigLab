import { instrumentCourseMos } from './courseMos.ts';
import type { Params } from './models.ts';
import { validateParams } from './models.ts';
import { sramEndNs } from './sram.ts';

function buildmakeSramNetlist(input: Params, stepPs = 2) {
  const p = validateParams('sram', input);
  if (![1, 2].includes(stepPs)) throw new Error('SRAM 最大步长须为 1 或 2 ps');
  const ns = (v: number) => Number(v.toFixed(9)) + 'n';
  const wordline = p.mode === 0 ? '0' : `PWL(0 0 1n 0 1.02n ${p.vdd} ${ns(1.02 + p.pulse)} ${p.vdd} ${ns(1.04 + p.pulse)} 0)`;
  const enable = p.mode === 2 ? `PWL(0 0 .88n 0 .9n ${p.vdd} ${ns(1.14 + p.pulse)} ${p.vdd} ${ns(1.16 + p.pulse)} 0)` : '0';
  return `Signal Lab - 6T SRAM ${['hold', 'read', 'write'][p.mode]} / educational LEVEL 1
* Six core MOS; independent hold/read inverter replicas below measure VTC.
* Fixed explicit cell capacitors; no intrinsic C, body effect, mismatch or leakage.
* 50 ohm ideal peripheral switches are NOT transistor-level precharge/write drivers.
VDD vdd 0 ${p.vdd}
VWL wl 0 ${wordline}
VPRE pre 0 PWL(0 ${p.vdd} .78n ${p.vdd} .8n 0)
VWE we 0 ${enable}
VDL dl 0 ${p.data * p.vdd}
VDR dr 0 ${(1 - p.data) * p.vdd}
MPQ q qb vdd vdd PTEACH W=${p.pu}u L=1u
MNQ q qb 0 0 NTEACH W=${p.pd}u L=1u
MPB qb q vdd vdd PTEACH W=${p.pu}u L=1u
MNB qb q 0 0 NTEACH W=${p.pd}u L=1u
MAL bl wl q 0 NTEACH W=${p.pg}u L=1u
MAR blb wl qb 0 NTEACH W=${p.pg}u L=1u
CQ q 0 10f
CQB qb 0 10f
CBL bl 0 ${p.cbl}f
CBLB blb 0 ${p.cbl}f
SPREL bl vdd pre 0 PERIPH
SPRER blb vdd pre 0 PERIPH
SEQUAL bl blb pre 0 PERIPH
SWL bl dl we 0 PERIPH
SWR blb dr we 0 PERIPH
.model PERIPH SW(RON=50 ROFF=1e15 VT=${p.vdd / 2} VH=0)
.model NTEACH NMOS(LEVEL=1 VTO=.4 KP=200u LAMBDA=0 GAMMA=0)
.model PTEACH PMOS(LEVEL=1 VTO=-.4 KP=100u LAMBDA=0 GAMMA=0)
* DC replicas: feedback opened; read replica BL=WL=VDD.
VTEST test 0 0
MHUP vh test vdd vdd PTEACH W=${p.pu}u L=1u
MHDN vh test 0 0 NTEACH W=${p.pd}u L=1u
MRUP vr test vdd vdd PTEACH W=${p.pu}u L=1u
MRDN vr test 0 0 NTEACH W=${p.pd}u L=1u
MRAC vdd vdd vr 0 NTEACH W=${p.pg}u L=1u
.ic v(q)=${p.initial * p.vdd} v(qb)=${(1 - p.initial) * p.vdd} v(bl)=${p.vdd} v(blb)=${p.vdd}
.nodeset v(q)=${p.initial * p.vdd} v(qb)=${(1 - p.initial) * p.vdd}
.options reltol=1e-7 abstol=1e-15 vntol=1e-9 chgtol=1e-20
.control
set noaskquit
set wr_singlescale
set wr_vecnames
tran ${stepPs}p ${ns(sramEndNs(p))} 0 ${stepPs}p uic
wrdata sram-tran.dat v(q) v(qb) v(bl) v(blb) v(wl) v(pre)
wrdata sram-controls.dat v(wl) v(pre) v(we) v(dl) v(dr)
let isupply = -i(VDD)
wrdata sram-current.dat isupply
dc VTEST 0 ${p.vdd} ${p.vdd / 300}
wrdata sram-vtc.dat v(vh) v(vr)
quit
.endc
.end
`;
}

export function makeSramNetlist(...args:Parameters<typeof buildmakeSramNetlist>){return instrumentCourseMos(buildmakeSramNetlist(...args),'tran');}
