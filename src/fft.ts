// Radix-2 FFT with single-sided mean-square powers; includes DC and Nyquist.
export function fftPower(values: number[]): number[] {
  const n = values.length;
  if (n < 2 || (n & (n - 1))) throw new Error('FFT length must be a power of two');
  const re = [...values], im = new Array<number>(n).fill(0);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let i = 0; i < n; i += len) for (let j = 0; j < len / 2; j++) {
      const a = -2 * Math.PI * j / len, c = Math.cos(a), s = Math.sin(a), k = i + j, l = k + len / 2;
      const tr = re[l] * c - im[l] * s, ti = re[l] * s + im[l] * c;
      re[l] = re[k] - tr; im[l] = im[k] - ti; re[k] += tr; im[k] += ti;
    }
  }
  return Array.from({ length: n / 2 + 1 }, (_, i) => (re[i] ** 2 + im[i] ** 2) / (n * n) * (i === 0 || i === n / 2 ? 1 : 2));
}
