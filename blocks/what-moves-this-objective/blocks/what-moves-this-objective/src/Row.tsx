import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { alreadyWritten, openRow, saveCheckin, saveKeyResult, useHistory, type Draft, type KeyResult } from "./data"
import { num, points, whole, withUnit } from "./format"
import { actualAt, zonedNow, parseNumber, progressOf, stepFor, type Share } from "./rollup"

/** Water up to the lower of the two figures, then what the tried value adds or takes away. */
export function Fill({ saved, live }: { saved: number; live: number }) {
  const low = Math.min(saved, live)
  return (
    <>
      <span className="water" style={{ width: `${low}%` }} />
      <span className={live < saved ? "change loss" : "change"} style={{ left: `${low}%`, width: `${Math.abs(live - saved)}%` }} />
    </>
  )
}

type Props = {
  kr: KeyResult
  saved: Share
  live: Share
  /** Bar length in percent of the heaviest key result. */
  width: number
  open: boolean
  disabled: boolean
  onToggle: () => void
  draft: string | null
  setDraft: (draft: string | null) => void
  onLock: (locked: boolean) => void
}

export function Row({ kr, saved, live, width, open, disabled, onToggle, draft, setDraft, onLock }: Props) {
  const actual = draft === null ? kr.actual : parseNumber(draft)
  const state = progressOf({ ...kr, actual }).state
  const canDrag = open && !disabled && kr.start !== null && kr.target !== null && kr.start !== kr.target
  const nudge = (by: number) => setDraft(num(Number(((actual ?? kr.start ?? 0) + by * stepFor(kr)).toFixed(3))))
  const toward = (kr.target ?? 0) < (kr.start ?? 0) ? -1 : 1
  const drag = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect()
    const value = actualAt(((e.clientX - box.left) / box.width) * 100, kr)
    if (value !== null) setDraft(num(value))
  }
  const keys = (e: KeyboardEvent) => {
    const up = e.key === "ArrowUp" || e.key === "ArrowRight"
    if (!up && e.key !== "ArrowDown" && e.key !== "ArrowLeft") return
    e.preventDefault()
    nudge(up ? toward : -toward)
  }
  return (
    <li className={open ? "row on" : "row"}>
      <button className="top" aria-expanded={open} disabled={disabled} onClick={onToggle}>
        <span className="what">
          <span className="name">{kr.name}</span>{" "}
          <small>
            {state === "incomplete" ? "Needs a start and a target"
              : kr.actual === null ? `No actual yet, target ${withUnit(kr.target, kr.unit)}`
              : `${actual !== null && actual !== kr.actual ? `Trying ${num(actual)}` : `${num(kr.actual)} now`}, target ${withUnit(kr.target, kr.unit)}`}
          </small>
        </span>
        <span className="won">{points(live.points)}</span>
        <span className={live.open === 0 ? "left none" : "left"}>{live.open === 0 ? "Done" : points(live.open)}</span>
      </button>
      <div className="bar" style={{ width: `${width}%` }} onClick={open ? undefined : onToggle}>
        <Fill saved={saved.progress} live={live.progress} />
        {canDrag && (
          <span
            className="handle" style={{ left: `${live.progress}%` }}
            role="slider" tabIndex={0} aria-label={`Actual for ${kr.name}`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={live.progress} aria-valuetext={`${withUnit(actual, kr.unit)}, ${whole(live.progress)}`}
            onKeyDown={keys}
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.dataset.drag = "1" }}
            onPointerMove={e => { if (e.currentTarget.dataset.drag) drag(e) }}
            onPointerUp={e => { delete e.currentTarget.dataset.drag }}
            onPointerCancel={e => { delete e.currentTarget.dataset.drag }}
          ><i /></span>
        )}
      </div>
      {open && <TryIt kr={kr} draft={draft} setDraft={setDraft} nudge={nudge} onLock={onLock} />}
    </li>
  )
}

type Phase =
  | { at: "idle" }
  | { at: "saving" }
  | { at: "saved"; from: number | null; to: number }
  | { at: "failed"; draft: Draft; keyResultSaved: boolean; from: number | null; message: string }

/** Saves the way the quarter block does: the key result row, then one check-in row. */
function TryIt({ kr, draft, setDraft, nudge, onLock }: Pick<Props, "kr" | "draft" | "setDraft" | "onLock"> & { nudge: (by: number) => void }) {
  const history = useHistory(kr)
  const [note, setNote] = useState("")
  const [phase, setPhase] = useState<Phase>({ at: "idle" })
  const [openError, setOpenError] = useState<string | null>(null)
  const actual = draft === null ? kr.actual : parseNumber(draft)
  const invalid = draft !== null && actual === null
  const changed = draft !== null && actual !== kr.actual
  const locked = phase.at === "saving" || phase.at === "failed"
  const step = num(stepFor(kr))

  useEffect(() => {
    onLock(locked)
    return () => onLock(false)
  }, [locked, onLock])
  useEffect(() => { if (draft !== null) setPhase(p => (p.at === "saved" ? { at: "idle" } : p)) }, [draft])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const write = async (d: Draft, keyResultSaved: boolean, from: number | null) => {
    setPhase({ at: "saving" })
    if (!keyResultSaved) {
      const r = await saveKeyResult(kr, d)
      if (!r.ok) return setPhase({ at: "failed", draft: d, keyResultSaved: false, from, message: r.message })
    }
    if (!(keyResultSaved && history.status === "ready" && alreadyWritten(history.items, d))) {
      const r = await saveCheckin(kr, d)
      if (!r.ok) return setPhase({ at: "failed", draft: d, keyResultSaved: true, from, message: r.message })
    }
    if (!mounted.current) return
    setDraft(null)
    setNote("")
    setPhase({ at: "saved", from, to: d.actual })
  }
  const ready = actual !== null && kr.target !== null && !locked
  const submit = () => {
    if (actual === null || kr.target === null || locked) return
    void write({ actual, target: kr.target, note: note.trim(), stamp: zonedNow().stamp }, false, kr.actual)
  }
  const drop = () => { setDraft(null); setPhase({ at: "idle" }) }

  return (
    <form className="try" onSubmit={e => e.preventDefault()}>
      <div className="inputs">
        <label className="field actual">
          <span>Try a new actual{kr.unit && `, ${kr.unit}`}</span>
          <span className="stepper">
            <button type="button" disabled={locked} aria-label={`Lower by ${step}`} onClick={() => nudge(-1)}>−</button>
            <input inputMode="decimal" disabled={locked} value={draft ?? num(kr.actual).replace("–", "")} aria-invalid={invalid}
              onFocus={e => e.currentTarget.select()} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter") submit() }} />
            <button type="button" disabled={locked} aria-label={`Raise by ${step}`} onClick={() => nudge(1)}>+</button>
          </span>
        </label>
        <label className="field">
          <span>What happened?</span>
          <input disabled={locked} value={note} maxLength={300} placeholder="Optional note" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === "Enter") submit() }} />
        </label>
      </div>
      <div className="actions">
        <button type="button" className="primary" disabled={!ready} onClick={submit}>{phase.at === "saving" ? "Saving…" : "Save check-in"}</button>
        {changed && !locked && <button type="button" className="plain" onClick={drop}>Discard</button>}
        {!changed && !locked && kr.target !== null && kr.actual !== kr.target && <button type="button" className="plain" onClick={() => setDraft(num(kr.target))}>Try the target</button>}
        <button type="button" className="plain end" onClick={() => void openRow(kr.page).then(setOpenError)}>Open row</button>
      </div>
      <div aria-live="polite">
        {invalid && <p className="problem">Enter a plain number, such as 4,700 or 4.2.</p>}
        {openError && <p className="problem" role="alert">Notion did not open the row. {openError}</p>}
        {phase.at === "saved" && draft === null && <p className="done">Saved to Notion: {num(phase.from)} → {num(phase.to)}, with a new check-in.</p>}
        {phase.at === "failed" && (
          <p className="problem" role="alert">
            {phase.keyResultSaved ? "The key result is saved, but its check-in is not in the history yet." : "Notion did not confirm the change, so it may not be saved."}{" "}
            {phase.message}{" "}
            <button type="button" className="plain" onClick={() => void write(phase.draft, phase.keyResultSaved, phase.from)}>{phase.keyResultSaved ? "Write the check-in" : "Try again"}</button>{" "}
            <button type="button" className="plain" onClick={drop}>{phase.keyResultSaved ? "Leave it out" : "Discard"}</button>
          </p>
        )}
      </div>
    </form>
  )
}
