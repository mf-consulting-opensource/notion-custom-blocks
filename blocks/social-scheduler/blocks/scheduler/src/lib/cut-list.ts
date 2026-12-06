// The Inbox's Cuts tab, as a rule over plain facts: which social cuts to list,
// in what order, and in what state. Pure: no Notion here.

export type CutFacts = {
  /** Normalised page id. */
  key: string
  status: string | null
  /** `<slug>/<id>`; its slug groups cuts of one video when Video ID is empty. */
  cutId: string | null
  videoId: string | null
  /** sha256 of the final.mp4 the cut was taken from. */
  finalSha: string | null
  /** Row creation time (ISO); "newest" means this. */
  created: string | null
  /** Posts rows related through the cut's LinkedIn Posts relation. */
  postIds: string[]
}

export type CutState = {
  /** A post already relates to this cut (from either side of the relation). */
  used: boolean
  /** A newer row of the same video was cut from a different final: timestamps may be off. */
  stale: boolean
}

export const READY = "Ready to Post"

const videoOf = (c: CutFacts) => c.videoId?.trim() || c.cutId?.split("/")[0]?.trim() || null
const at = (c: CutFacts) => c.created ?? ""

/**
 * The Cuts tab: `Ready to Post` cuts, newest first. Used cuts (a post relates to
 * them, or their key is in `usedKeys`) are hidden unless `showUsed`; `hidden`
 * counts them. Staleness looks at every row given, whatever its status.
 */
export function cutList<C extends CutFacts>(all: C[], opts: { usedKeys?: Set<string>; showUsed?: boolean } = {}): { items: Array<C & CutState>; hidden: number } {
  const used = (c: C) => c.postIds.length > 0 || Boolean(opts.usedKeys?.has(c.key))
  const stale = (c: C) => {
    const video = videoOf(c)
    if (!video || !c.finalSha) return false
    return all.some((o) => o !== c && videoOf(o) === video && o.finalSha && o.finalSha !== c.finalSha && at(o) > at(c))
  }
  const ready = all.filter((c) => c.status === READY).sort((a, b) => at(b).localeCompare(at(a)))
  const items = ready
    .map((c) => ({ ...c, used: used(c), stale: stale(c) }))
    .filter((c) => opts.showUsed || !c.used)
  return { items, hidden: ready.filter(used).length }
}
