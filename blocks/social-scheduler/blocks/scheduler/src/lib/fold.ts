// The fold: where LinkedIn cuts a post with "…more". Pure: the caller passes a
// line counter (the block measures with a hidden element of the card's width).
// Returns null when the whole post shows.

export type FoldConfig = { maxLines: number; cap: number }
export type Fold = { cut: number; mid: boolean; tail: string; chars: number }

export const FOLD = { desktop: { maxLines: 3, cap: 210 }, mobile: { maxLines: 3, cap: 140 } } satisfies Record<string, FoldConfig>

export function foldInfo(text: string, lines: (s: string) => number, cfg: FoldConfig): Fold | null {
  if (!text.trim()) return null
  const { maxLines, cap } = cfg
  const paras = text.split("\n")
  let budget = maxLines
  let idx = 0
  let cut: number | null = null
  for (const p of paras) {
    const n = p.length ? lines(p) : 1
    if (n <= budget) {
      budget -= n
      idx += p.length + 1
      if (budget === 0) {
        cut = idx
        break
      }
    } else {
      // Largest prefix that still fits with "…more" sharing the last line.
      let lo = 0
      let hi = p.length
      let best = 0
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (lines(p.slice(0, mid) + "…more") <= budget) {
          best = mid
          lo = mid + 1
        } else hi = mid - 1
      }
      let k = best
      if (k < p.length && p[k] !== " ") {
        const sp = p.lastIndexOf(" ", k)
        if (sp > 0) k = sp
      }
      cut = idx + k
      break
    }
  }
  if (cut === null && text.length > cap) cut = cap
  if (cut !== null && cut > cap) cut = cap
  if (cut !== null && cut === cap) {
    const k = Math.max(text.lastIndexOf(" ", cap), text.lastIndexOf("\n", cap))
    if (k > 0) cut = k
  }
  if (cut === null || cut >= text.length || !text.slice(cut).trim()) return null
  const above = text.slice(0, cut)
  const before = above.replace(/\s+$/, "")
  const atBreak = /\n\s*$/.test(above) || /^[ \t]*\n/.test(text.slice(cut))
  const ends = /[.!?…:;"”')\]]$/.test(before) || /\p{Extended_Pictographic}$/u.test(before)
  const words = before.split(/\s+/)
  return { cut, mid: !atBreak && !ends, tail: words.slice(-4).join(" "), chars: before.length }
}
