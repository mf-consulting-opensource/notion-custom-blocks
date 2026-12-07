// Deletes the live query hasn't caught up with. Delete archives a post's row (GLOSSARY:
// Delete), but the host's subscription can keep delivering an archived row, and needn't
// redeliver an unarchived one. So the block remembers
// its own deletes and restores, and lays them over every snapshot until the query agrees.

import type { Loaded, Post } from "./data.ts"

/**
 * What `usePosts()` gives. Only a ready, settled, untruncated snapshot can show a row is gone:
 * a refreshing query may have cleared its rows, and a truncated one may hold it past its limit.
 */
export type Snapshot = Loaded<Post> & { refreshing?: boolean; truncated?: boolean }

/** A restored post: the copy to show, and the edit time of the row as it was when deleted. */
type Restored = { copy: Post; staleAt: string }

export type Deletes = {
  /** Deleted here → the edit time of the row as it was when deleted; kept off the list while the query still delivers it. */
  hidden: ReadonlyMap<string, string>
  /**
   * Restored here (Undo), shown from Notion's own snapshot in place of any delivered row, until
   * the query delivers the row edited after the delete: a delivery no newer is the stale pre-delete row.
   */
  restored: ReadonlyMap<string, Restored>
}

export const NO_DELETES: Deletes = { hidden: new Map(), restored: new Map() }

/** Notion confirmed the archive of `post` (the row as shown when deleted): off the list. */
export function hide(d: Deletes, post: Post): Deletes {
  const restored = new Map(d.restored)
  restored.delete(post.key)
  return { hidden: new Map(d.hidden).set(post.key, post.lastEdited), restored }
}

/** Notion confirmed the unarchive (Undo): back on the list from the unarchive's snapshot. */
export function restore(d: Deletes, post: Post): Deletes {
  const staleAt = d.hidden.get(post.key) ?? d.restored.get(post.key)?.staleAt ?? post.lastEdited
  const hidden = new Map(d.hidden)
  hidden.delete(post.key)
  return { hidden, restored: new Map(d.restored).set(post.key, { copy: post, staleAt }) }
}

/** The block saved a restored post: its copy follows Notion's snapshot of the save (no-op for other posts). */
export function saved(d: Deletes, post: Post): Deletes {
  const r = d.restored.get(post.key)
  if (!r) return d
  return { ...d, restored: new Map(d.restored).set(post.key, { ...r, copy: post }) }
}

/** A successful write can outlive its read-back. Keep the acknowledged text on a restored draft. */
export function savedText(d: Deletes, key: string, text: string, snapshot: Post | null): Deletes {
  if (snapshot) return saved(d, snapshot)
  const copy = d.restored.get(key)?.copy
  return copy ? saved(d, { ...copy, text }) : d
}

/** Edited after the delete. Strictly later: an edit in the same tick as the deleted row is indistinguishable from it. */
const fresh = (row: Post | undefined, r: Restored) => row !== undefined && Date.parse(row.lastEdited) > Date.parse(r.staleAt)

/**
 * Forget what the query now agrees with: a deleted row it no longer delivers (complete snapshots
 * only), a restored row it delivers edited after the delete. Returns `d` itself when nothing changed.
 */
export function settle(d: Deletes, snapshot: Snapshot): Deletes {
  if (snapshot.status !== "ready" || snapshot.refreshing) return d
  const live = new Map(snapshot.items.map((p) => [p.key, p]))
  const goneHidden = snapshot.truncated ? [] : [...d.hidden.keys()].filter((k) => !live.has(k))
  const backRestored = [...d.restored].filter(([k, r]) => fresh(live.get(k), r)).map(([k]) => k)
  if (!goneHidden.length && !backRestored.length) return d
  const hidden = new Map(d.hidden)
  for (const k of goneHidden) hidden.delete(k)
  const restored = new Map(d.restored)
  for (const k of backRestored) restored.delete(k)
  return { hidden, restored }
}

/** The posts to show: the delivered rows without the deleted ones, restored copies in place of stale deliveries (or added). */
export function visible(d: Deletes, delivered: readonly Post[]): Post[] {
  const shown = delivered.filter((p) => !d.hidden.has(p.key)).map((p) => {
    const r = d.restored.get(p.key)
    return r && !fresh(p, r) ? r.copy : p
  })
  const live = new Set(delivered.map((p) => p.key))
  for (const [k, r] of d.restored) if (!live.has(k)) shown.push(r.copy)
  return shown
}
