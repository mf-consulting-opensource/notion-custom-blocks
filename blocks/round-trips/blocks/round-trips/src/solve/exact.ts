// Held-Karp dynamic programming: the proven shortest closed tour that starts and ends at the depot (index 0).
// Time O(2^n · n²), memory O(2^n · n); used up to EXACT_MAX_STOPS stops.

/** Returns the visiting order of stops 1..n (matrix indices) and its length. */
export function exactTour(d: number[][]): { order: number[]; length: number } {
  const n = d.length - 1
  if (n <= 0) return { order: [], length: 0 }
  const full = 1 << n
  const cost = new Float64Array(full * n).fill(Infinity)
  const prev = new Int8Array(full * n).fill(-1)
  for (let j = 0; j < n; j++) cost[(1 << j) * n + j] = d[0][j + 1]
  for (let mask = 1; mask < full; mask++) {
    for (let j = 0; j < n; j++) {
      if (!(mask & (1 << j))) continue
      const here = cost[mask * n + j]
      if (here === Infinity) continue
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue
        const next = mask | (1 << k)
        const c = here + d[j + 1][k + 1]
        if (c < cost[next * n + k]) {
          cost[next * n + k] = c
          prev[next * n + k] = j
        }
      }
    }
  }
  let best = Infinity
  let last = -1
  for (let j = 0; j < n; j++) {
    const c = cost[(full - 1) * n + j] + d[j + 1][0]
    if (c < best) { best = c; last = j }
  }
  const order: number[] = []
  let mask = full - 1
  let j = last
  while (j >= 0) {
    order.push(j + 1)
    const p = prev[mask * n + j]
    mask &= ~(1 << j)
    j = p
  }
  return { order: order.reverse(), length: best }
}
