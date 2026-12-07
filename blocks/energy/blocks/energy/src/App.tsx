import { NotionPage } from "@notionhq/custom-blocks/pages"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { useTheme } from "@notionhq/custom-blocks/react"
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { localDay, localTime } from "./dates.ts"
import { CARD, clockOf, FLOOR, fitsNow, focusedMinutes, GAP, LEVELS, minuteOf, plan, stackHeight, windowAt, windowAtX, WINDOWS, xAt, curve, type Level, type Window } from "./day.ts"
import { clock, phase, remainingSeconds } from "./session.ts"
import { useTasks } from "./store.ts"
import type { Task } from "./task.ts"

type Drag = { key: string; dx: number; dy: number; over: Level | null }
type Note =
  | { kind: "saving" | "saved"; key: string; title: string; from: Level | null; to: Level | null }
  | { kind: "failed"; message: string; retry: () => void }

/** Holds one deep task too many, so the block keeps its height while tasks move. */
const MIN_STAGE = 434

export function App() {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const date = new Date(now)
  const minute = minuteOf(localTime(date))
  const store = useTasks(localDay(date))
  const { tasks, setEnergy } = store
  const [selected, setSelected] = useState<string | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const stage = useRef<HTMLDivElement>(null)

  const live = tasks.some((t) => phase(t.session, now) === "Running")
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), live ? 1000 : 5000)
    return () => clearInterval(t)
  }, [live])
  useEffect(() => {
    if (note?.kind !== "saved") return
    const t = setTimeout(() => setNote((n) => (n === note ? null : n)), 8000)
    return () => clearTimeout(t)
  }, [note])

  async function openRow(id: string) {
    setNote(null)
    const result = await openPage(NotionPage.fromId(id), { mode: "side_peek" })
    if (result.status === "error") setNote({ kind: "failed", message: result.error.message, retry: () => void openRow(id) })
  }

  async function move(task: Task, to: Level | null) {
    if (task.energy === to) return
    const about = { key: task.key, title: task.title, from: task.energy }
    const mine: Note = { kind: "saving", ...about, to }
    setNote(mine)
    const result = await setEnergy(task.key, to)
    // A newer move owns the message line; a failure always gets it.
    if (!result.ok) setNote({ kind: "failed", message: `Not saved. “${task.title}” is back where it was. ${result.message}`, retry: () => void move(task, to) })
    else setNote((n) => (n === mine ? { kind: "saved", ...about, to: result.energy } : n))
  }

  /** The level under the pointer, or null outside the picture. */
  function levelAt(x: number, y: number): Level | null {
    const r = stage.current?.getBoundingClientRect()
    if (!r || x < r.left || x > r.right || y < r.top - 40 || y > r.bottom + 80) return null
    return windowAtX((x - r.left) / r.width).level
  }

  const handlers = (task: Task) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !e.isPrimary) return
      const el = e.currentTarget
      const id = e.pointerId
      const start = { x: e.clientX, y: e.clientY }
      let moved = false
      // Captured on press, so a fast drag that leaves the card at once still belongs to it.
      el.setPointerCapture(id)
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return
        const dx = ev.clientX - start.x, dy = ev.clientY - start.y
        if (!moved && Math.hypot(dx, dy) < 6) return
        if (!moved) {
          moved = true
          setSelected(null)
        }
        setDrag({ key: task.key, dx, dy, over: levelAt(ev.clientX, ev.clientY) })
      }
      const finish = (ev: Event) => {
        if (ev instanceof PointerEvent && ev.pointerId !== id) return
        if (ev instanceof KeyboardEvent && ev.key !== "Escape") return
        el.removeEventListener("pointermove", onMove)
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) el.removeEventListener(name, finish)
        window.removeEventListener("keydown", finish)
        if (!moved) return
        // The click that follows a drag must not also select the card.
        const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
        el.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 50)
        setDrag(null)
        const to = ev.type === "pointerup" ? levelAt((ev as PointerEvent).clientX, (ev as PointerEvent).clientY) : null
        if (to) void move(task, to)
      }
      el.addEventListener("pointermove", onMove)
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(name, finish)
      window.addEventListener("keydown", finish)
    },
    onClick: () => setSelected((k) => (k === task.key ? null : task.key)),
  })

  if (store.failure && !tasks.length) return <main className="energy" data-theme={theme}><div className="notice" role="alert"><h1>Can’t load today</h1><p>{store.failure}</p></div></main>
  if (store.loading && !tasks.length) return <main className="energy" data-theme={theme}><div className="notice" aria-busy="true"><p>Getting your day…</p></div></main>

  const day = plan(tasks, minute)
  const fit = fitsNow(tasks, minute, now)
  const current = windowAt(minute)
  const picked = tasks.find((t) => t.key === selected && t.status !== "Done")
  const openCount = tasks.length - day.done.length
  const height = Math.max(MIN_STAGE, ...WINDOWS.map((w) => stackHeight(w.level, day.placed[w.id].length) + 34))
  const nowX = xAt(minute)
  const nowY = curve(nowX)

  return (
    <main className="energy" data-theme={theme} data-dragging={drag ? true : undefined}>
      <header className="top">
        <div className="right-now">
          <p className="when">{localTime(date)}</p>
          <h1>{current ? `${current.level} until ${clockOf(current.to)}` : minute < WINDOWS[0].from ? `The day starts at ${clockOf(WINDOWS[0].from)}` : "The day is over"}</h1>
          <p className="fits">
            {fit ? (
              <><span>{phase(fit.session, now) === "Running" ? "You’re on" : minute < WINDOWS[0].from ? "First up:" : "Fits right now:"}</span> <button type="button" onClick={() => void openRow(fit.key)}>{fit.title}</button></>
            ) : openCount === 0 ? (tasks.length ? "Everything planned for today is done." : "Nothing planned for today.")
              : current ? `Nothing here is ${current.level === "Light" ? "light" : "this easy or easier"}. Move a task, or take a break.` : `${openCount} still open.`}
          </p>
        </div>
        <dl className="figures">
          <div><dt>min focused</dt><dd>{focusedMinutes(tasks)}</dd></div>
          <div><dt>of {tasks.length} done</dt><dd>{day.done.length}</dd></div>
        </dl>
      </header>

      {day.unplaced.length > 0 && (
        <section className="tray" aria-label="Tasks without an energy level">
          <p>How much energy do these need?</p>
          <div>
            {day.unplaced.map((t) => (
              <button key={t.key} type="button" className="chip" aria-pressed={selected === t.key} data-lifted={drag?.key === t.key || undefined}
                style={drag?.key === t.key ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(-1.5deg)` } : undefined} {...handlers(t)}>{t.title}</button>
            ))}
          </div>
        </section>
      )}

      <div className="stage" ref={stage} style={{ height }}>
        <Hill nowX={nowX} over={drag?.over ?? null} />
        <div className="now-line" style={{ left: `${nowX * 100}%`, height: nowY }} aria-hidden="true" />
        <div className="now-bead" style={{ left: `${nowX * 100}%`, bottom: nowY }} aria-hidden="true" />
        {WINDOWS.flatMap((w) =>
          day.placed[w.id].map((t, i) => (
            <Card key={t.key} task={t} window={w} index={i} now={now} fits={fit?.key === t.key} extra={i >= w.room}
              selected={selected === t.key} drag={drag?.key === t.key ? drag : null} handlers={handlers(t)} />
          )),
        )}
      </div>

      <div className="axis">
        {WINDOWS.map((w) => {
          const count = day.placed[w.id].length
          const left = w.room - count
          return (
            <div key={w.id} data-level={w.level} data-over={drag?.over === w.level || undefined} data-full={left < 0 || undefined} style={{ flexGrow: (w.x1 - w.x0) * 100 }}>
              <strong>{w.level}</strong>
              <span>{w.name}, {clockOf(w.from)}</span>
              <em>{left < 0 ? `${-left} too many` : left === 0 ? "Full" : `Room for ${left}`}</em>
            </div>
          )
        })}
      </div>

      <footer className="foot">
        {note?.kind === "failed" ? (
          <p role="alert">{note.message} <button type="button" className="link" onClick={note.retry}>Try again</button></p>
        ) : picked ? (
          <div className="pick">
            <p>{picked.title}</p>
            <div className="levels" role="radiogroup" aria-label={`Energy for ${picked.title}`}>
              {LEVELS.map((l) => <button key={l} type="button" role="radio" aria-checked={picked.energy === l} data-level={l} onClick={() => void move(picked, l)}>{l}</button>)}
            </div>
            <button type="button" className="btn" onClick={() => void openRow(picked.key)}>Open the row</button>
          </div>
        ) : note ? (
          <p aria-live="polite">
            {note.kind === "saving" ? "Saving to Notion…" : <><strong className="ok">Saved to Notion.</strong> {note.title}: Energy is {note.to ?? "empty"}. <button type="button" className="link" onClick={() => {
              const t = tasks.find((x) => x.key === note.key)
              if (t) void move(t, note.from)
            }}>Undo</button></>}
          </p>
        ) : (
          <>
            <p className="verdict" data-over={day.over.length > 0 || undefined}>
              {day.over.length ? <><strong>{day.over.map((o) => `${o.by} ${o.level.toLowerCase()} ${o.by === 1 ? "task" : "tasks"} too many.`).join(" ")}</strong> Drag one to another part of the day.</>
                : openCount === 0 ? "" : day.unplaced.length ? "Drag a task under the curve." : <><strong>Your day fits.</strong> Every task sits under the curve.</>}
            </p>
            {day.done.length > 0 && <ul className="done" aria-label="Done today">{day.done.slice(-2).map((t) => <li key={t.key}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>{t.title}</li>)}</ul>}
          </>
        )}
        {store.truncated && <p>Showing the first {store.truncated} tasks.</p>}
      </footer>
    </main>
  )
}

const STEPS = 160
const LINE = Array.from({ length: STEPS + 1 }, (_, i) => `${((i / STEPS) * 1000).toFixed(1)} ${(400 - curve(i / STEPS)).toFixed(1)}`).join(" L")

/** Drawn once at 400px tall and pinned to the floor, so the curve never moves when the stage grows. */
function Hill({ nowX, over }: { nowX: number; over: Level | null }) {
  return (
    <svg className="hill" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="warmth">
          <stop offset="0" className="deep" /><stop offset=".27" className="deep" />
          <stop offset=".38" className="light" /><stop offset=".45" className="light" />
          <stop offset=".56" className="steady" /><stop offset=".72" className="steady" />
          <stop offset=".83" className="light" /><stop offset="1" className="light" />
        </linearGradient>
        <clipPath id="under"><path d={`M0 400 L${LINE} L1000 400 Z`} /></clipPath>
      </defs>
      <g clipPath="url(#under)">
        <rect width="1000" height="400" fill="url(#warmth)" />
        <rect className="past" width={nowX * 1000} height="400" />
        {WINDOWS.map((w) => <rect key={w.id} className="target" data-on={over === w.level || undefined} x={w.x0 * 1000} width={(w.x1 - w.x0) * 1000} height="400" />)}
      </g>
      <path className="crest" d={`M${LINE}`} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

type CardProps = {
  task: Task; window: Window; index: number; now: number; fits: boolean; extra: boolean; selected: boolean; drag: Drag | null
  handlers: { onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void; onClick: () => void }
}

function Card({ task, window: w, index, now, fits, extra, selected, drag, handlers }: CardProps) {
  const p = phase(task.session, now)
  const style = {
    "--mid": `${((w.x0 + w.x1) / 2) * 100}%`,
    "--col": `${(w.x1 - w.x0) * 100}%`,
    bottom: FLOOR + index * (CARD[w.level] + GAP),
    height: CARD[w.level],
    transform: drag ? `translate(${drag.dx}px, ${drag.dy}px) rotate(-1.5deg) scale(1.03)` : undefined,
  } as CSSProperties
  return (
    <button type="button" className="card" style={style} data-level={w.level} data-extra={extra || undefined} data-fits={fits || undefined}
      data-lifted={drag ? true : undefined} aria-pressed={selected} {...handlers}>
      <span className="title">{task.title}</span>
      {w.level === "Deep" && task.note && <span className="next">{task.note}</span>}
      {p !== "Ready" ? <span className="timer">{p === "Finished" ? "Time’s up" : `${p === "Running" ? "Focusing" : "Paused"} ${clock(remainingSeconds(task.session!, now))}`}</span>
        : w.level === "Steady" && task.area && <span className="next">{task.area}</span>}
    </button>
  )
}
