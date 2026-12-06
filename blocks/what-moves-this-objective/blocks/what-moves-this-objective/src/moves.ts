// What the module adds to the shared arithmetic in rollup.ts: the order to push things in, and the pace.
import { round1, type Rollup } from "./rollup.ts"

/** Indexes of the key results, most points left to win first. Ties: the heavier one, then the row order. */
export const rank = (r: Rollup): number[] =>
  r.shares.map((_, i) => i).sort((a, b) => r.shares[b].open - r.shares[a].open || r.shares[b].share - r.shares[a].share || a - b)

/** Points still open on the whole objective, in the same hundredths as the rows below it. */
export const openTotal = (r: Rollup) => r.shares.reduce((sum, s) => sum + Math.round(s.open * 100), 0) / 100

/** Everyone who shares the top spot, so the headline never names one of two equals. */
export function leaders(r: Rollup): number[] {
  const order = rank(r)
  const top = r.shares[order[0]]?.open ?? 0
  return top > 0 ? order.filter(i => r.shares[i].open === top) : []
}

/** Objective progress minus the share of the quarter that has passed: below 0 is behind an even pace. */
export const pace = (progress: number, elapsed: number) => round1(progress - elapsed)

/** Keeps rows where they were while one is being edited; rows that appeared since go last. */
export function hold(order: string[], held: string[] | null): string[] {
  if (!held) return order
  return [...held.filter(id => order.includes(id)), ...order.filter(id => !held.includes(id))]
}
