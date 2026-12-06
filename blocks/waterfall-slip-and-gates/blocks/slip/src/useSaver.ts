// Applies a slip the way the page block does: log first, then the rows, then the outcome.
import { useEffect, useMemo, useState } from "react"
import { type Batch, type BatchState, inverse, same, type WriteReport, writeChanges } from "../../../shared/changes.ts"
import { count, long } from "../../../shared/format.ts"
import { message, type SlipIO } from "../../../shared/plan-data.ts"
import type { Change, Dates, Slip, Task } from "../../../shared/schedule.ts"

export type Run = { verb: "Saving" | "Restoring"; done: number; total: number }
export type Notice = { tone: "good" | "bad"; text: string }

export function useSaver(live: Task[], batches: Batch[], io: SlipIO) {
  const [run, setRun] = useState<Run | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  // Saved dates the live query hasn't delivered yet.
  const [saved, setSaved] = useState<Map<string, Dates>>(new Map())

  useEffect(() => {
    if (!saved.size) return
    const rows = new Map(live.map((t) => [t.id, t]))
    if ([...saved].every(([id, d]) => !rows.has(id) || same(rows.get(id)!, d))) return setSaved(new Map())
    const timer = setTimeout(() => setSaved(new Map()), 8000)
    return () => clearTimeout(timer)
  }, [live, saved])
  const tasks = useMemo(() => (saved.size ? live.map((t) => ({ ...t, ...saved.get(t.id) })) : live), [live, saved])
  const nameOf = (id: string) => live.find((t) => t.id === id)?.title ?? "a missing row"

  async function write(verb: Run["verb"], changes: Change[], batch: () => Promise<string>, ok: BatchState, partial: BatchState, outcome: string) {
    const target = new Map(changes.map((c) => [c.id, c.to]))
    setNotice(null)
    setRun({ verb, done: 0, total: changes.length })
    let id: string
    try {
      id = await batch()
    } catch (e) {
      setRun(null)
      setNotice({ tone: "bad", text: `Nothing was changed. The change log couldn't be written: ${message(e)}` })
      return
    }
    const report = await writeChanges(changes, io, (done) => setRun((r) => r && { ...r, done }))
    setSaved(new Map(report.saved.map((x) => [x, target.get(x)!])))
    let logProblem = ""
    await io.setBatchState(id, report.failed.length ? partial : ok).catch((e) => (logProblem = ` The change log wasn't updated: ${message(e)}`))
    setRun(null)
    const clean = !report.failed.length && !report.drifted.length && !logProblem
    setNotice({ tone: clean ? "good" : "bad", text: describe(verb, report, changes.length, outcome, nameOf) + logProblem })
  }

  // Newest change that still stands. A fresh "Applying" may be someone else's save in progress.
  const last = batches.find((b) => b.state !== "Undone")
  const settled = last?.state === "Applied"
  const busyElsewhere = !!last && !settled && !last.state.startsWith("Partly") && Date.now() - Date.parse(last.loggedAt) <= 30_000

  return {
    tasks, run, notice,
    clearNotice: () => setNotice(null),
    undoable: settled ? last : null,
    stuck: !run && last && !settled && !busyElsewhere ? last : null,
    busyElsewhere: !run && busyElsewhere,
    apply: (slip: Slip, title: string, delivery: string) =>
      write(
        "Saving", slip.changes,
        () => io.createBatch({ title: `${title}: +${count(slip.days, "working day")}`, state: "Applying", deliveryBefore: slip.before.end, deliveryAfter: slip.after.end, changes: slip.changes }),
        "Applied", "Partly applied",
        slip.after.end === slip.before.end ? `${delivery} stays on ${long(slip.after.end)}.` : `${delivery} is now ${long(slip.after.end)}.`,
      ),
    finish: (b: Batch) => write("Saving", b.changes, async () => (await io.setBatchState(b.id, "Applying"), b.id), "Applied", "Partly applied", "The change is complete."),
    undo: (b: Batch, delivery: string) =>
      write("Restoring", inverse(b.changes), async () => (await io.setBatchState(b.id, "Undoing"), b.id), "Undone", "Partly undone", `${delivery} is back to ${long(b.deliveryBefore)}.`),
  }
}

function describe(verb: Run["verb"], r: WriteReport, total: number, outcome: string, nameOf: (id: string) => string): string {
  const names = (ids: string[]) => ids.slice(0, 2).map(nameOf).join(", ") + (ids.length > 2 ? ` and ${ids.length - 2} more` : "")
  if (r.failed.length) return `${r.saved.length} of ${total} rows saved. Not saved: ${names(r.failed.map((f) => f.id))}.`
  if (r.drifted.length) return `${r.saved.length} of ${total} rows saved. Left alone because the dates were edited since: ${names(r.drifted)}.`
  return `${count(r.saved.length, "row")} ${verb === "Restoring" ? "restored" : "saved"}. ${outcome}`
}
