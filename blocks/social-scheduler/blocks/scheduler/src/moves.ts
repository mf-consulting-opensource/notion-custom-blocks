// Moves: planned changes of scheduled posts' times on the Week screen (GLOSSARY: Move).
// Pure: the Week screen renders these answers; App applies them as reschedule requests.
import type { Post } from "./data.ts"
import { atDay, hm, sameInstant, type DayInfo } from "./time.ts"

export type Move = { key: string; from: string; to: string }
export type Moves = Move[]
export type Target = { kind: "slot"; at: string } | { kind: "post"; key: string } | { kind: "day"; day: DayInfo }
export type Planned = Post & { at: string | null; movedFrom: string | null }

/** The publisher may already be sending a post this close to its time, and a target this close may pass before the publisher acts. */
export const LEAD_MS = 10 * 60_000
/** Keeps a batch of moves small: scheduling services limit queued posts and API requests. */
export const MAX_MOVES = 10

const ms = (iso: string) => Date.parse(iso)

/** Where a post sits now: Requested Time while a reschedule is pending, else its scheduled (or publish) time. */
export function timeOf(p: Post): string | null {
  if (p.status === "published") return p.publishedAt
  if (p.status === "draft") return null
  if (p.pendingAction === "reschedule" && p.requestedTime) return p.requestedTime
  return p.scheduledFor
}

export function canDrag(p: Post, now: Date): boolean {
  return p.status === "scheduled" && Boolean(p.queueId) && !p.request && !p.pendingAction && p.scheduledFor !== null && ms(p.scheduledFor) - +now > LEAD_MS
}

/**
 * Sets one post's planned time. A move keeps the origin it was first staged from, so
 * stillValid can tell when the row changed meanwhile; a time equal to that origin removes it.
 */
function put(moves: Moves, p: Post, to: string): Moves {
  const from = moves.find((m) => m.key === p.key)?.from ?? p.scheduledFor!
  const rest = moves.filter((m) => m.key !== p.key)
  return sameInstant(from, to) ? rest : [...rest, { key: p.key, from, to }]
}

/** `held`: applied moves still drawn at their targets (see inFlight); those posts can't move or be swapped with yet. */
export function planDrop(moves: Moves, posts: Post[], key: string, target: Target, now: Date, held: Moves = []): Moves | { refused: string } {
  const p = posts.find((x) => x.key === key)
  if (!p || !canDrag(p, now)) return { refused: "This post can't be moved" }
  const isHeld = (k: string) => held.some((m) => m.key === k)
  if (isHeld(key)) return { refused: "This post is still moving — give it a moment" }
  const at = new Map(planned(posts, [...held.filter((h) => !moves.some((m) => m.key === h.key)), ...moves]).map((x) => [x.key, x.at]))
  const cur = at.get(key)!
  let to: string
  let other: Post | null = null
  if (target.kind === "post") {
    if (target.key === key) return moves
    other = posts.find((x) => x.key === target.key) ?? null
    if (!other || !canDrag(other, now)) return { refused: "That post can't be moved" }
    if (isHeld(other.key)) return { refused: "That post is still moving — give it a moment" }
    to = at.get(other.key)!
  } else {
    to = target.kind === "slot" ? target.at : atDay(target.day, hm(cur))
  }
  if (sameInstant(cur, to)) return moves
  if (ms(to) - +now <= LEAD_MS) return { refused: "That time is too soon — pick a later one" }
  if (!other && posts.some((x) => x.key !== key && x.status !== "draft" && sameInstant(at.get(x.key) ?? null, to))) {
    return { refused: "Another post is already at that time — drop onto it to swap" }
  }
  let next = put(moves, p, to)
  if (other) next = put(next, other, cur)
  if (next.length > MAX_MOVES) return { refused: `At most ${MAX_MOVES} moves at a time — apply these first` }
  return next
}

export function planned(posts: Post[], moves: Moves): Planned[] {
  const byKey = new Map(moves.map((m) => [m.key, m]))
  return posts.map((p) => {
    const m = byKey.get(p.key)
    return { ...p, at: m ? m.to : timeOf(p), movedFrom: m ? m.from : null }
  })
}

/** Moves still valid against the live rows, checked right before applying. */
export function stillValid(moves: Moves, posts: Post[], now: Date): { apply: Moves; dropped: Array<{ move: Move; why: string }> } {
  const apply: Moves = []
  const dropped: Array<{ move: Move; why: string }> = []
  for (const move of moves) {
    const p = posts.find((x) => x.key === move.key)
    const why = !p
      ? "The post is gone"
      : !canDrag(p, now)
        ? "The post is no longer movable"
        : !sameInstant(p.scheduledFor, move.from)
          ? "The post moved meanwhile"
          : ms(move.to) - +now <= LEAD_MS
            ? "The new time is too soon now"
            : null
    if (why) dropped.push({ move, why })
    else apply.push(move)
  }
  return { apply, dropped }
}

/** How long an applied move is tracked (drawn at its target, its error reported) while Notion and the publisher catch up. */
export const HOLD_MS = 90_000
export type Applied = { move: Move; at: number }

/**
 * Applied moves still drawn at their targets (so posts don't jump back while the row
 * write and the publisher catch up), and the ones the rows now settle — with the
 * publisher's error if the reschedule failed.
 */
export function inFlight(applied: Applied[], posts: Post[], now: Date): { holding: Applied[]; done: Array<{ move: Move; error: string | null }> } {
  const holding: Applied[] = []
  const done: Array<{ move: Move; error: string | null }> = []
  for (const a of applied) {
    const p = posts.find((x) => x.key === a.move.key)
    if (!p) continue
    // Settled only once the publisher wrote the accepted time; a pending request (Requested Time) is still in flight.
    if (!p.request && sameInstant(p.scheduledFor, a.move.to)) done.push({ move: a.move, error: null })
    // Notion's last-edited time is minute-rounded: an error is the publisher's answer only if the row changed since Apply.
    else if (!p.request && p.error && ms(p.lastEdited) >= a.at - 60_000) done.push({ move: a.move, error: p.error })
    else if (+now - a.at > HOLD_MS) done.push({ move: a.move, error: null })
    else holding.push(a)
  }
  return { holding, done }
}
