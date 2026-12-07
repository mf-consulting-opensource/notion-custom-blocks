import { useEffect, useRef, useState } from "react"
import { alreadyWritten, openRow, saveCheckin, saveKeyResult, useHistory, type Draft, type KeyResult } from "./data"
import { num, pct, points, whole } from "./format"
import { History } from "./History"
import { zonedNow, parseNumber, progressOf, stepFor, type Share } from "./rollup"

export type Edit = { actual: string | null; target: string | null }
type Phase =
  | { at: "idle" }
  | { at: "saving" }
  | { at: "saved"; from: number | null; to: number }
  | { at: "failed"; draft: Draft; keyResultSaved: boolean; from: number | null; message: string }

type Props = {
  kr: KeyResult
  edit: Edit
  setEdit: (edit: Edit) => void
  share: Share
  objectiveProgress: number | null
  /** The same figure before rounding to one decimal. */
  sum: number
  /** True while a save is running or half done: the tank must not change the draft underneath it. */
  onLock: (locked: boolean) => void
}

export function Detail({ kr, edit, setEdit, share, objectiveProgress, sum, onLock }: Props) {
  const history = useHistory(kr)
  const [note, setNote] = useState("")
  const [phase, setPhase] = useState<Phase>({ at: "idle" })
  const [openError, setOpenError] = useState<string | null>(null)

  const actual = edit.actual === null ? kr.actual : parseNumber(edit.actual)
  const target = edit.target === null ? kr.target : parseNumber(edit.target)
  const invalid = (edit.actual !== null && actual === null) || (edit.target !== null && target === null)
  const changed = actual !== kr.actual || target !== kr.target
  const preview = { ...kr, actual, target }
  const now = progressOf(preview)
  const step = stepFor(preview)
  const busy = phase.at === "saving"
  const locked = busy || phase.at === "failed"
  useEffect(() => {
    onLock(locked)
    return () => onLock(false)
  }, [locked, onLock])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const write = async (draft: Draft, keyResultSaved: boolean, from: number | null) => {
    setPhase({ at: "saving" })
    if (!keyResultSaved) {
      const r = await saveKeyResult(kr, draft)
      if (!r.ok) return setPhase({ at: "failed", draft, keyResultSaved: false, from, message: r.message })
    }
    if (!(keyResultSaved && history.status === "ready" && alreadyWritten(history.items, draft))) {
      const r = await saveCheckin(kr, draft)
      if (!r.ok) return setPhase({ at: "failed", draft, keyResultSaved: true, from, message: r.message })
    }
    if (!mounted.current) return // Saved, but the viewer has moved on to another key result.
    setEdit({ actual: null, target: null })
    setNote("")
    setPhase({ at: "saved", from, to: draft.actual })
  }
  const submit = () => {
    if (actual === null || target === null || invalid || busy) return
    void write({ actual, target, note: note.trim(), stamp: zonedNow().stamp }, false, kr.actual)
  }
  const change = (next: Partial<Edit>) => {
    if (phase.at !== "idle") setPhase({ at: "idle" })
    setEdit({ ...edit, ...next })
  }
  const nudge = (by: number) => change({ actual: num(Number(((actual ?? kr.start ?? 0) + by * step).toFixed(3))) })

  const distance = kr.start !== null && target !== null ? Math.abs(target - kr.start) : null
  const covered = kr.start !== null && actual !== null && target !== null ? (target < kr.start ? kr.start - actual : actual - kr.start) : null
  return (
    <div className="detail">
      <section className="update" aria-label="Update this key result">
        <div className="detail-head">
          <div>
            <h2>{kr.name}</h2>
            <p className="quiet">{[kr.owner, kr.direction === "lower" ? "lower is better" : "higher is better"].filter(Boolean).join(", ")}</p>
          </div>
        </div>

        <form onSubmit={e => e.preventDefault()}>
          <div className="fields">
            <label className="field">
              <span>Actual{kr.unit && `, ${kr.unit}`}</span>
              <span className="stepper">
                <button type="button" disabled={locked} aria-label={`Lower by ${num(step)}`} onClick={() => nudge(-1)}>−</button>
                <input inputMode="decimal" disabled={locked} value={edit.actual ?? num(kr.actual).replace("–", "")} aria-invalid={edit.actual !== null && actual === null}
                  onFocus={e => e.currentTarget.select()} onChange={e => change({ actual: e.target.value })} onKeyDown={e => { if (e.key === "Enter") submit() }} />
                <button type="button" disabled={locked} aria-label={`Raise by ${num(step)}`} onClick={() => nudge(1)}>+</button>
              </span>
            </label>
            <label className="field small">
              <span>Target</span>
              <input inputMode="decimal" disabled={locked} value={edit.target ?? num(kr.target).replace("–", "")} aria-invalid={edit.target !== null && target === null}
                onFocus={e => e.currentTarget.select()} onChange={e => change({ target: e.target.value })} onKeyDown={e => { if (e.key === "Enter") submit() }} />
            </label>
          </div>
          <label className="field">
            <span>What happened?</span>
            <input disabled={locked} value={note} maxLength={300} placeholder="Optional note for the history" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === "Enter") submit() }} />
          </label>
          <div className="actions">
            <button type="button" className="primary" disabled={busy || invalid || actual === null || target === null || phase.at === "failed"} onClick={submit}>{busy ? "Saving…" : "Save check-in"}</button>
            {changed && !busy && phase.at !== "failed" && <button type="button" className="plain" onClick={() => change({ actual: null, target: null })}>Discard</button>}
            <button type="button" className="plain end" onClick={() => void openRow(kr.page).then(setOpenError)}>Open row in Notion</button>
          </div>
        </form>

        <div className="status" aria-live="polite">
          {invalid && <p className="problem">Enter a plain number, such as 4,700 or 4.2.</p>}
          {openError && <p className="problem" role="alert">Notion did not open the row. {openError}</p>}
          {phase.at === "saved" && !changed && kr.actual === phase.to && <p className="saved">Saved to Notion: {num(phase.from)} → {num(phase.to)}, with a new check-in.</p>}
          {phase.at === "failed" && (
            <p className="problem" role="alert">
              {phase.keyResultSaved ? "The key result is saved, but its check-in is not in the history yet." : "Notion did not confirm the change, so it may not be saved."}{" "}
              {phase.message}{" "}
              <button type="button" className="plain" onClick={() => void write(phase.draft, phase.keyResultSaved, phase.from)}>{phase.keyResultSaved ? "Write the check-in" : "Try again"}</button>{" "}
              {!phase.keyResultSaved && <button type="button" className="plain" onClick={() => change({ actual: null, target: null })}>Discard</button>}
            </p>
          )}
        </div>

        <dl className="sums">
          <div>
            <dt>Progress</dt>
            <dd>
              {now.state === "incomplete" ? "Needs a start and a target, so it counts as 0."
                : now.state === "no-actual" ? "No actual yet, so it counts as 0."
                : distance === 0 ? <>Start and target are the same, so it is met or not. <b>{whole(now.progress)}</b></>
                : <><span>{num(Number(covered!.toFixed(3)))} of {num(Number(distance!.toFixed(3)))} {kr.unit === "%" ? "points" : kr.unit} covered</span> <b>{whole(now.progress)}</b></>}
              {now.state === "past-target" && <small>It is {whole(now.raw)} of the way and counts as 100%.</small>}
              {now.state === "below-start" && <small>It is behind where it started and counts as 0%.</small>}
            </dd>
          </div>
          <div>
            <dt>Adds to the objective</dt>
            <dd><span>{num(Number(share.share.toFixed(1)))}% weight × {whole(now.progress)}</span> <b>{points(share.points)} points</b></dd>
          </div>
          <div>
            <dt>Objective</dt>
            <dd><span>{objectiveProgress === null ? "" : `${points(share.points)} + ${points(sum - share.points)} from the others`}</span> <b>{pct(objectiveProgress)}</b></dd>
          </div>
        </dl>
      </section>
      <History kr={kr} history={history} />
    </div>
  )
}
