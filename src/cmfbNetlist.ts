import { cmfbBias, cmfbCycles, cmfbDiff, cmfbParameters, validateCmfb } from './cmfb.ts';
import type { CmfbConfig } from './cmfb.ts';
export function makeCmfbNetlist(input: CmfbConfig, stepsPerCycle = 1000) {
  const c = validateCmfb(input);
  if (![1000, 2000].includes(stepsPerCycle)) throw new Error('SC-CMFB 数值精度无效');
  const { period: t, dead: d, phaseTime: on, cp, cn } = cmfbParameters(c), rise = t / 100000;
  const pwl = (sign: number) => {
    const parts: number[] = [0, c.cmrefV + c.cmStepMv / 1000 + sign * cmfbDiff(c, 0) / 2];
    for (let n = 1; n < cmfbCycles; n++) { parts.push(n * t, c.cmrefV + c.cmStepMv / 1000 + sign * cmfbDiff(c, n - 1) / 2, n * t + rise, c.cmrefV + c.cmStepMv / 1000 + sign * cmfbDiff(c, n) / 2); }
    parts.push(cmfbCycles * t, parts.at(-1)!); return parts.join(' ');
  };
  // Injection occurs after phi2 opens. Only Ch+Cp holds the node at that instant.
  const qi = c.chargeFc * 1e-15 / (t / 10000 + rise);
  return `SC-CMFB charge-refresh sensing network (prescribed outputs, NOT a closed-loop OTA)
VREF ref 0 ${c.cmrefV}
VBIAS bias 0 ${cmfbBias}
VOP op 0 PWL(${pwl(1)})
VON on 0 PWL(${pwl(-1)})
VPH1 ph1 0 PULSE(0 1 ${d / 2} ${rise} ${rise} ${on - rise} ${t})
VPH2 ph2 0 PULSE(0 1 ${t / 2 + d / 2} ${rise} ${rise} ${on - rise} ${t})
.model SWCM SW(Ron=${c.ronOhm} Roff=1e12 Vt=0.5 Vh=0.05)
S1 tp ref ph1 0 SWCM
S2 bp bias ph1 0 SWCM
S3 tp op ph2 0 SWCM
S4 bp fb ph2 0 SWCM
S5 tn ref ph1 0 SWCM
S6 bn bias ph1 0 SWCM
S7 tn on ph2 0 SWCM
S8 bn fb ph2 0 SWCM
CSP tp bp ${cp}p IC=${c.cmrefV - cmfbBias}
CSN tn bn ${cn}p IC=${c.cmrefV - cmfbBias}
CH fb bias ${c.holdPf}p IC=0
${c.parasiticPf > 0 ? `CP fb bias ${c.parasiticPf}p IC=0` : '* Cp = 0'}
* Charge injection is an explicit independent current pulse, not a MOS charge model.
IINJ bias fb PULSE(0 ${qi} ${t - d / 4} ${rise} ${rise} ${t / 10000} ${t})
.ic V(fb)=${cmfbBias} V(tp)=${c.cmrefV} V(tn)=${c.cmrefV} V(bp)=${cmfbBias} V(bn)=${cmfbBias}
.options reltol=1e-6 abstol=1e-13 vntol=1e-9 method=gear
.control
set wr_singlescale
set wr_vecnames
set numdgt=15
tran ${t / stepsPerCycle} ${cmfbCycles * t} 0 ${t / stepsPerCycle} uic
wrdata cmfb.dat v(fb) v(op) v(on) v(ph1) v(ph2)
print v(fb)[0]
.endc
.end
`;
}
