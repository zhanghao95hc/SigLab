import type { Params, Point } from './models.ts';
import { windowedSpectrum } from './spectralAnalysis.ts';
export { windowedSpectrum } from './spectralAnalysis.ts';
import { sampleParameters } from './extraModels.ts';
import { continuousTrackResponse } from './continuousSampling.ts';
export type AcquisitionModel='frozen'|'continuous';

export type SpectrumWindow = 'rect' | 'hann';
export type SpectrumTone = 'follow' | 'coherent' | 'half-bin';
export const spectrumLengths = [256, 1024, 4096] as const;
export const fullScaleSinePower = .5 ** 2 / 2; // 1 Vpp full-scale sine, V²
export const spectrumFloor = -160;
export const powerDbfs = (power: number) => Math.max(spectrumFloor, 10 * Math.log10(Math.max(power, 1e-30) / fullScaleSinePower));
export const gainDb = (gain: number) => Math.max(spectrumFloor, 20 * Math.log10(Math.max(Math.abs(gain), 1e-30)));
export const foldFrequency = (frequency: number, fs: number) => Math.abs(((frequency + fs / 2) % fs + fs) % fs - fs / 2);
export const holdGain = (f: number) => Math.abs(f) < 1e-14 ? 1 : Math.abs(Math.sin(Math.PI * f) / (Math.PI * f));

/** Frozen-input acquisition model, not the continuous-time switch aperture. */
export function acquisitionResponse(alpha: number, omega: number) {
  const real = 1 - alpha * Math.cos(omega), imag = alpha * Math.sin(omega);
  return { gain: (1 - alpha) / Math.hypot(real, imag), phase: -Math.atan2(imag, real) };
}

export function samplingSpectrum(p: Params, n = 1024, window: SpectrumWindow = 'hann', tone: SpectrumTone = 'follow', model:AcquisitionModel='frozen') {
  if (!spectrumLengths.some(v => v === n)) throw new Error('Unsupported spectrum length');
  if (!['follow', 'coherent', 'half-bin'].includes(tone)) throw new Error('Unknown test tone');
  const a = sampleParameters(p), binWidth = p.fs / n; // kHz
  const offset = tone === 'half-bin' ? .5 : 0;
  const nearestCycle = Math.min(Math.floor(900 / binWidth - offset), Math.max(Math.ceil(1 / binWidth - offset), Math.round(p.fin / binWidth - offset)));
  const frequency = tone === 'follow' ? p.fin : (nearestCycle + offset) * binWidth;
  const alias = foldFrequency(frequency, p.fs), cycles = alias / binWidth;
  const coherent = Math.abs(cycles - Math.round(cycles)) < 1e-8;
  if(model!=='frozen'&&model!=='continuous')throw Error('采集模型无效');
  const omega = 2 * Math.PI * (model==='continuous'?frequency:alias) / p.fs;
  const frozenResponse=acquisitionResponse(a.alpha,omega),continuousResponse=continuousTrackResponse(p,frequency*1000);
  const response=model==='continuous'?continuousResponse:frozenResponse;
  const input: number[] = [], acquired: number[] = [];
  // Initialize at the exact periodic steady state; exclude startup settling from the FFT.
  for (let i = 0; i < n; i++) {
    const v = .45 * Math.cos(omega * i);
    input.push(v); acquired.push(.45*response.gain*Math.cos(omega*i+response.phase));
  }
  const ideal = windowedSpectrum(input, window), actual = windowedSpectrum(acquired, window);
  const points = (powers: number[]): Point[] => powers.slice(1).map((v, i) => ({ x: (i + 1) * binWidth, y: powerDbfs(v) }));
  let peakBin = 1;
  for (let i = 2; i < actual.powers.length; i++) if (actual.powers[i] > actual.powers[peakBin]) peakBin = i;
  // Independent fully settled white kT/C reference; no random noise added to either FFT.
  const noiseBinPower = 2 * a.noise ** 2 * actual.enbw / n;
  const noiseDensity = 2 * a.noise ** 2 / (p.fs * 1000); // one-sided V²/Hz, interior bins
  const responsePoints = Array.from({ length: 257 }, (_, i) => {
    const normalized = i / 512, x = normalized * p.fs;
    const rc = model==='continuous'?continuousTrackResponse(p,normalized*p.fs*1000).gain:acquisitionResponse(a.alpha,2*Math.PI*normalized).gain, zoh = holdGain(normalized);
    return { x, rc: gainDb(rc), zoh: gainDb(zoh), combined: gainDb(rc * zoh) };
  });
  const replicas: number[] = [];
  for (let k = -3; k <= 3; k++) for (const sign of [-1, 1]) {
    const f = k + sign * alias / p.fs;
    if (f >= -2 - 1e-10 && f <= 2 + 1e-10 && !replicas.some(v => Math.abs(v - f) < 1e-10)) replicas.push(f);
  }
  return {
      ...a, n, window, tone, model, frequency, alias, cycles, coherent, binWidth,
    durationMs: n / p.fs, input, acquired, ideal, actual,
    idealPoints: points(ideal.powers), actualPoints: points(actual.powers),
    peakBin, peakFrequency: peakBin * binWidth, peakDbfs: powerDbfs(actual.powers[peakBin]),
    response, frozenResponse, continuousResponse, zohAtAlias: holdGain(alias / p.fs), responsePoints,
    noiseBinPower, noiseBinDbfs: powerDbfs(noiseBinPower), noiseDensity,
    replicas: replicas.sort((x, y) => x - y),
    atDc: alias < 1e-9, atNyquist: Math.abs(alias - p.fs / 2) < 1e-9,
  };
}

export function samplingSpectrumCsv(p: Params, m: ReturnType<typeof samplingSpectrum>) {
  const metadata = [
    ['model',m.model==='continuous'?'continuous_sine_track_hold_periodic_steady_state':'frozen_input_RC_periodic_steady_state'],
    ['fs_kSps', p.fs], ['course_fin_kHz', p.fin], ['fft_fin_kHz', m.frequency], ['alias_kHz', m.alias],
    ['Ron_kohm', p.ron], ['Cs_pF', p.cap], ['acquisition_duty_percent', p.duty], ['target_bits_not_quantized', p.bits],
    ['N', m.n], ['window', m.window], ['tone_mode', m.tone], ['bin_width_kHz', m.binWidth],
    ['coherent_gain', m.actual.coherentGain], ['ENBW_bins', m.actual.enbw], ['FS_sine_power_V2', fullScaleSinePower],
    ['mean_removed_before_window', 'yes'], ['fully_settled_kTC_reference_Vrms', m.noise],
    ['white_kTC_reference_V2_per_Hz', m.noiseDensity], ['display_floor_dBFS', spectrumFloor],
    ['noise_reference_scope', 'independent_fully_settled_white_limit_not_added_not_RC_filtered_near_DC_omitted'],
  ];
  const rows = m.actual.powers.map((v, i) => {
    // Mean removal changes DC and the adjacent periodic-Hann bin's noise response.
    const noisePower = i === 0 || (m.window === 'hann' && i === 1) ? '' : m.noiseBinPower / (i === m.n / 2 ? 2 : 1);
    return [i, i * m.binWidth, m.ideal.powers[i], v, powerDbfs(m.ideal.powers[i]), powerDbfs(v), noisePower].join(',');
  });
  return metadata.map(row => '# ' + row.join(',')).join('\n') + '\n' +
    'bin,frequency_kHz,ideal_CG_corrected_V2,RC_CG_corrected_V2,ideal_dBFS,RC_dBFS,independent_white_kTC_reference_V2\n' + rows.join('\n');
}
