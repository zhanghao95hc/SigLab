export type SpectrumSettings = { n: number; window: 'hann' | 'rect'; tone: 'follow' | 'coherent' | 'half-bin'; noise: boolean; model?:'continuous'|'frozen' };
export const spectrumSettings: SpectrumSettings = { n: 1024, window: 'hann', tone: 'follow', noise: false, model:'continuous' };
export function validateSpectrumSettings(raw: unknown): SpectrumSettings {
  const r = raw as SpectrumSettings;
  if (!r || ![256,1024,4096].includes(r.n) || !['hann','rect'].includes(r.window) || !['follow','coherent','half-bin'].includes(r.tone) || typeof r.noise !== 'boolean') throw Error('频谱设置无效');
  if(r.model!==undefined&&r.model!=='frozen'&&r.model!=='continuous')throw Error('采集模型设置无效');
  return { n:r.n, window:r.window, tone:r.tone, noise:r.noise,...(r.model?{model:r.model}:{}) };
}

export const adcShapingDefaults = { osr: 16, bits: 6, dsMode: 'same', alpha: 1, noise: 0, amplitude: .55, view: 'fft' };
export function validateAdcShapingSettings(raw: unknown): typeof adcShapingDefaults {
  const r = raw as typeof adcShapingDefaults;
  if (!r || ![4,8,16,32,64,128].includes(r.osr) || ![4,5,6,8,10,12].includes(r.bits)
    || !['same','one'].includes(r.dsMode) || ![0,.5,.8,.95,1].includes(r.alpha) || ![0,.05,.2,.5].includes(r.noise)
    || ![.2,.55,.9,.99].includes(r.amplitude) || !['fft','ntf','time'].includes(r.view)) throw Error('ADC 整形实验设置无效');
  return { osr:r.osr, bits:r.bits, dsMode:r.dsMode, alpha:r.alpha, noise:r.noise, amplitude:r.amplitude, view:r.view };
}
