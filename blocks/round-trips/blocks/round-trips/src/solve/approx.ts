// Heuristic for larger tours: nearest neighbour from the depot, then 2-opt until no move shortens the tour.
// No optimality claim. 2-opt only accepts improving moves, so the result is never longer than the start.

export function tourLength(d: number[][], order: number[]): number {
  if (order.length === 0) return 0
  let sum = d[0][order[0]]
  for (let i = 1; i < order.length; i++) sum += d[order[i - 1]][order[i]]
  return sum + d[order[order.length - 1]][0]
}

export function nearestNeighbour(d: number[][]): number[] {
  const n = d.length - 1
  const left = new Set(Array.from({ length: n }, (_, i) => i + 1))
  const order: number[] = []
  let at = 0
  while (left.size) {
    let pick = -1
    for (const k of left) if (pick < 0 || d[at][k] < d[at][pick]) pick = k
    order.push(pick)
    left.delete(pick)
    at = pick
  }
  return order
}

export function twoOpt(d: number[][], start: number[], maxPasses = 1000): number[] {
  // Work on the closed tour depot → order → depot; the depot stays at both ends.
  const t = [0, ...start, 0]
  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false
    for (let i = 1; i < t.length - 2; i++) {
      for (let k = i + 1; k < t.length - 1; k++) {
        const delta = d[t[i - 1]][t[k]] + d[t[i]][t[k + 1]] - d[t[i - 1]][t[i]] - d[t[k]][t[k + 1]]
        if (delta < -1e-9) {
          for (let a = i, b = k; a < b; a++, b--) [t[a], t[b]] = [t[b], t[a]]
          improved = true
        }
      }
    }
    if (!improved) break
  }
  return t.slice(1, -1)
}

export function approxTour(d: number[][]): { order: number[]; length: number; startLength: number } {
  const start = nearestNeighbour(d)
  const order = twoOpt(d, start)
  return { order, length: tourLength(d, order), startLength: tourLength(d, start) }
}
