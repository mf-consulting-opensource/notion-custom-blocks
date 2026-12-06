// Score rules and the save sequence, with Notion behind a small interface so failures can be tested.

export type ScoreRow = { key: string; pilot: string; lit: number; isPlayer: boolean }

export type Standing = { rank: number; of: number; next: { pilot: string; lit: number } | null }

/** Where `best` sits among the rivals, and who is next to beat. Ties rank above the rival. */
export function standing(rows: ScoreRow[], best: number): Standing {
  const rivals = rows.filter(r => !r.isPlayer)
  const ahead = rivals.filter(r => r.lit > best).sort((a, b) => a.lit - b.lit)
  return {
    rank: ahead.length + 1,
    of: rivals.length + 1,
    next: ahead[0] ? { pilot: ahead[0].pilot, lit: ahead[0].lit } : null,
  }
}

export type StoredBest =
  | { status: "row"; key: string; lit: number }
  | { status: "none" }
  | { status: "error"; reason: string }

export type WriteResult = { status: "ok"; lit: number | null } | { status: "error"; reason: string }

export type ScoreStore = {
  read(): Promise<StoredBest>
  update(key: string, lit: number): Promise<WriteResult>
  create(lit: number): Promise<WriteResult>
}

export type SaveResult =
  | { status: "saved"; best: number }
  /** Notion already holds an equal or better score, so nothing was written. */
  | { status: "kept"; best: number }
  | { status: "failed"; reason: string }

/** Writes `score` only if it beats what Notion holds now, and reports "saved" only once Notion confirms it. */
export async function saveBest(score: number, store: ScoreStore): Promise<SaveResult> {
  const before = await store.read()
  if (before.status === "error") return { status: "failed", reason: before.reason }
  if (before.status === "row" && before.lit >= score) return { status: "kept", best: before.lit }

  const write = before.status === "row" ? await store.update(before.key, score) : await store.create(score)
  if (write.status === "ok" && write.lit === score) return { status: "saved", best: score }

  // A write that errored or timed out may still have landed. Look before calling it lost.
  const after = await store.read()
  if (after.status === "row" && after.lit >= score) return { status: "saved", best: after.lit }
  return { status: "failed", reason: write.status === "error" ? write.reason : "Notion returned a different score" }
}
