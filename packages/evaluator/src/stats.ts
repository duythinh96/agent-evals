/** Khoảng tin cậy Wilson 95% cho tỉ lệ k/n, trả về phần trăm. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 100]
  const p = k / n
  const d = 1 + (z * z) / n
  const center = (p + (z * z) / (2 * n)) / d
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return [round1(Math.max(0, center - half) * 100), round1(Math.min(1, center + half) * 100)]
}

export const round1 = (x: number): number => Math.round(x * 10) / 10

export const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
