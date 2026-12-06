// Applying a slip to the rows: what was planned, what really got saved, and how to go back.
import { toDay, toIso } from "./calendar.ts"
import type { Change, Dates } from "./schedule.ts"

export type BatchState = "Applying" | "Applied" | "Partly applied" | "Undoing" | "Undone" | "Partly undone"

/** One applied slip, kept as a row in the Plan Changes database. */
export type Batch = {
  id: string
  title: string
  state: BatchState
  loggedAt: string
  deliveryBefore: number
  deliveryAfter: number
  changes: Change[]
}

/** The row access this needs. Implemented by Notion and by the in-memory preview. */
export type RowIO = {
  readDates(id: string): Promise<Dates | null>
  writeDates(id: string, dates: Dates): Promise<void>
}

export type WriteReport = {
  saved: string[]
  failed: { id: string; message: string }[]
  /** Rows somebody else has edited since. They are left as they are. */
  drifted: string[]
}

export const same = (a: Dates | null, b: Dates): boolean => !!a && a.start === b.start && a.end === b.end

export const inverse = (changes: Change[]): Change[] => changes.map((c) => ({ id: c.id, from: c.to, to: c.from }))

/**
 * Writes every change and reports what the rows really hold afterwards. Safe to run again:
 * rows that already have their target dates count as saved.
 */
export async function writeChanges(
  changes: Change[],
  io: RowIO,
  onProgress: (done: number) => void = () => {},
  concurrency = 4,
): Promise<WriteReport> {
  const report: WriteReport = { saved: [], failed: [], drifted: [] }
  const queue = [...changes]
  let done = 0

  const one = async (c: Change) => {
    try {
      const now = await io.readDates(c.id)
      if (same(now, c.to)) return void report.saved.push(c.id)
      if (!same(now, c.from)) return void report.drifted.push(c.id)
      await io.writeDates(c.id, c.to)
      report.saved.push(c.id)
    } catch (e) {
      // An error doesn't prove the write was lost, so the row has the last word.
      const now = await io.readDates(c.id).catch(() => null)
      if (same(now, c.to)) report.saved.push(c.id)
      else report.failed.push({ id: c.id, message: e instanceof Error ? e.message : String(e) })
    }
  }
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      await one(c)
      onProgress(++done)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, changes.length) }, worker))
  return report
}

/** How the rows compare with a batch right now. */
export function reconcile(batch: Batch, current: (id: string) => Dates | null) {
  const count = { new: 0, old: 0, other: 0 }
  for (const c of batch.changes) {
    const now = current(c.id)
    count[same(now, c.to) ? "new" : same(now, c.from) ? "old" : "other"]++
  }
  return count
}

const pack = (d: Dates) => `${toIso(d.start)}/${toIso(d.end)}`
const unpack = (s: string): Dates => {
  const [start, end] = s.split("/")
  return { start: toDay(start), end: toDay(end) }
}

/** One line per row: `<page id> old start/old end > new start/new end`. */
export const encodeChanges = (changes: Change[]): string =>
  changes.map((c) => `${c.id.replaceAll("-", "")} ${pack(c.from)} > ${pack(c.to)}`).join("\n")

/**
 * Splits the encoded log into pieces of at most `max` characters, at line ends, because Notion
 * caps one rich text item at 2,000 characters. Joined again, the pieces are the original text.
 */
export function chunkLines(text: string, max = 2000): string[] {
  const out: string[] = []
  let piece = ""
  for (const line of text.split("\n").map((l, i, all) => (i < all.length - 1 ? `${l}\n` : l))) {
    if (piece && piece.length + line.length > max) {
      out.push(piece)
      piece = ""
    }
    piece += line
  }
  if (piece || !out.length) out.push(piece)
  return out
}

export function decodeChanges(text: string): Change[] {
  const out: Change[] = []
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^([0-9a-f]{32}) (\S+) > (\S+)$/)
    if (!m) continue
    const id = m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")
    out.push({ id, from: unpack(m[2]), to: unpack(m[3]) })
  }
  return out
}
