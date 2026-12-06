import { type CSSProperties, type PointerEvent, useLayoutEffect, useMemo, useRef, useState } from "react"
import { isWorkday, today, toIso, weekday, workdaysBetween } from "./calendar.ts"
import { long, MONTHS, monthOf, phaseName, phasesOf, short, span } from "./format.ts"
import type { Analysis, Slip, Task } from "./schedule.ts"

type Props = {
  tasks: Task[]
  analysis: Analysis
  /** The slip being previewed: adds ghosts at the old dates. */
  slip: Slip | null
  selected: string | null
  range: { from: number; to: number }
  collapsed: Set<string>
  rowHeight: number
  locked: boolean
  showPhases: boolean
  onSelect(id: string): void
  onOpen(id: string): void
  onSlip(id: string, days: number): void
  onToggle?(phase: string): void
  onPhase?(phase: string): void
}

type Row = { kind: "phase"; phase: string; tasks: Task[]; top: number } | { kind: "task"; task: Task; top: number }

export function Gantt(p: Props) {
  const lane = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [dragging, setDragging] = useState(false)
  useLayoutEffect(() => {
    const el = lane.current!
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { from, to } = p.range
  const px = width / (to - from + 1)
  const x = (day: number) => (day - from) * px
  const H = p.rowHeight
  const barTop = Math.round(H * 0.2)

  const rows = useMemo(() => {
    const out: Row[] = []
    const push = (r: { kind: "phase"; phase: string; tasks: Task[] } | { kind: "task"; task: Task }) => out.push({ ...r, top: out.length * H })
    for (const g of phasesOf(p.tasks)) {
      if (p.showPhases) push({ kind: "phase", ...g })
      if (!p.showPhases || !p.collapsed.has(g.phase)) for (const task of g.tasks) push({ kind: "task", task })
    }
    return out
  }, [p.tasks, p.collapsed, p.showPhases, H])
  const topOf = new Map(rows.flatMap((r) => (r.kind === "task" ? [[r.task.id, r.top] as const] : [])))
  const moved = new Map(p.slip?.changes.map((c, i) => [c.id, { ...c, i }]))
  const absorbed = new Set(p.slip?.absorbed)
  const height = rows.length * H

  // Days
  const days = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const off: { day: number; n: number }[] = []
  for (const d of days)
    if (!isWorkday(d)) {
      const last = off.at(-1)
      if (last && last.day + last.n === d) last.n++
      else off.push({ day: d, n: 1 })
    }
  const months = days.filter((d) => toIso(d).endsWith("-01") || d === from)
  const weeks = days.filter((d) => weekday(d) === 1)
  const now = today()

  // Links worth drawing: the critical path, the selected task's neighbours, and the cascade.
  const links = p.tasks.flatMap((t) =>
    t.dependsOn.flatMap((pid) => {
      const pred = p.analysis.byId.get(pid)
      if (!pred || !topOf.has(pid) || !topOf.has(t.id)) return []
      const critical = p.analysis.critical.has(pid) && p.analysis.critical.has(t.id) && workdaysBetween(pred.end, t.start) === 1
      const near = p.selected === pid || p.selected === t.id
      const cascade = moved.has(pid) && moved.has(t.id)
      if (!critical && !near && !cascade) return []
      const y1 = topOf.get(pid)! + H / 2
      const down = topOf.get(t.id)! > topOf.get(pid)!
      const edge = topOf.get(t.id)! + (down ? barTop - 1 : H - barTop + 1)
      const x1 = x(pred.end + 1)
      const drop = t.milestone ? x(t.start) + px / 2 : x(t.start) + Math.min(5, px)
      return [{ key: `${pid}>${t.id}`, critical, d: `M${x1} ${y1}H${drop}V${t.milestone ? edge - (down ? 2 : -2) : edge}` }]
    }),
  )

  function startDrag(e: PointerEvent<HTMLButtonElement>, t: Task) {
    if (e.button !== 0) return
    p.onSelect(t.id)
    if (p.locked || t.status === "Done") return
    const el = e.currentTarget
    const origin = (p.slip?.id === t.id ? p.slip.before.byId.get(t.id)! : t).end
    const x0 = e.clientX
    let active = false
    let last = -1
    el.setPointerCapture(e.pointerId)
    const move = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - x0
      if (!active && Math.abs(dx) < 4) return
      if (!active) setDragging(true)
      active = true
      const days = Math.min(40, Math.max(0, workdaysBetween(origin, t.end + Math.round(dx / px))))
      if (days !== last) p.onSlip(t.id, (last = days))
    }
    const stop = () => {
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerup", stop)
      el.removeEventListener("pointercancel", stop)
      setDragging(false)
    }
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerup", stop)
    el.addEventListener("pointercancel", stop)
  }

  const box = (d: { start: number; end: number }): CSSProperties => ({ left: x(d.start), width: Math.max(3, x(d.end + 1) - x(d.start) - 1) })

  return (
    <div className="gantt" data-dragging={dragging || undefined} style={{ "--row": `${H}px`, "--bar-top": `${barTop}px` } as CSSProperties}>
      <div className="axis">
        <div className="names-head">{p.showPhases ? "" : "Task"}</div>
        <div className="lane-head">
          {width > 0 && months.map((d, i) => {
            const end = months[i + 1] ?? to + 1
            // Step aside for the "Today" label when it sits on the month's name.
            const nudge = now >= d && now < end && x(now) - x(d) < 56 ? x(now) - x(d) + px / 2 + 26 : 6
            return (end - d) * px > 34 + nudge && <span key={d} style={{ left: x(d), width: (end - d) * px, paddingLeft: nudge }}>{MONTHS[monthOf(d)]}</span>
          })}
          {width > 0 && now >= from && now <= to && <em style={{ left: x(now) + px / 2 }}>Today</em>}
        </div>
      </div>
      <div className="rows">
        <div className="names">
          {rows.map((r) =>
            r.kind === "phase" ? (
              <div className="name phase" key={r.phase}>
                <button className="fold" onClick={() => p.onToggle?.(r.phase)} aria-expanded={!p.collapsed.has(r.phase)} aria-label={`${p.collapsed.has(r.phase) ? "Show" : "Hide"} tasks in ${phaseName(r.phase)}`}>
                  <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 7 5 3 8.5" /></svg>
                </button>
                <button className="label" onClick={() => p.onPhase?.(r.phase)}>{phaseName(r.phase)}</button>
                <span className="aside">{r.tasks.every((t) => t.status === "Done") ? "Done" : ""}</span>
              </div>
            ) : (
              <button key={r.task.id} className="name task" data-on={p.selected === r.task.id || undefined} data-done={r.task.status === "Done" || undefined} onClick={() => p.onSelect(r.task.id)} onDoubleClick={() => p.onOpen(r.task.id)}>
                <span className="ref">{r.task.ref}</span>
                <span className="label">{r.task.title}</span>
                <span className="aside owner">{r.task.owner}</span>
              </button>
            ),
          )}
        </div>
        <div className="lane" ref={lane} style={{ height }}>
          {width > 0 && (
            <>
              {off.map((o) => <i key={o.day} className="off" style={{ left: x(o.day), width: o.n * px }} />)}
              {px * 7 > 14 && weeks.map((d) => <i key={d} className="week" style={{ left: x(d) }} />)}
              {rows.map((r) => r.kind === "task" && r.task.id === p.selected && <i key="on" className="row-on" style={{ top: r.top }} />)}
              {now >= from && now <= to && <i className="today" style={{ left: x(now) + px / 2 }} />}
              <svg className="links" width={width} height={height} key={p.slip ? `${p.slip.id}${p.slip.days}` : "plan"} aria-hidden="true">
                {links.sort((a, b) => Number(a.critical) - Number(b.critical)).map((l) => <path key={l.key} d={l.d} data-critical={l.critical || undefined} />)}
              </svg>
              {rows.map((r) => {
                if (r.kind === "phase") {
                  const s = { start: Math.min(...r.tasks.map((t) => t.start)), end: Math.max(...r.tasks.map((t) => t.end)) }
                  return <i key={r.phase} className="summary" data-done={r.tasks.every((t) => t.status === "Done") || undefined} style={{ ...box(s), top: r.top }} />
                }
                const t = r.task
                const m = moved.get(t.id)
                const critical = p.analysis.critical.has(t.id)
                const note = m ? `+${workdaysBetween(m.from.end, m.to.end)}` : absorbed.has(t.id) ? "holds" : ""
                const label = t.milestone ? short(t.start) : ""
                const anchor = t.milestone ? x(t.start) + px / 2 + 11 : x(t.end + 1) + 5
                const flip = anchor + 78 > width
                return (
                  <div key={t.id} style={{ "--delay": `${dragging ? 0 : Math.min(m?.i ?? 0, 16) * 55}ms`, top: r.top } as CSSProperties} className="item">
                    {m && (t.milestone
                      ? <i className="ghost diamond" style={{ left: x(m.from.start) + px / 2 }} />
                      : <i className="ghost" style={box(m.from)} />)}
                    <button
                      className={t.milestone ? "bar diamond" : "bar"}
                      style={t.milestone ? { left: x(t.start) + px / 2 } : box(t)}
                      data-critical={critical || undefined}
                      data-unknown={!!p.analysis.cycle || undefined}
                      data-state={t.status}
                      data-on={p.selected === t.id || undefined}
                      onPointerDown={(e) => startDrag(e, t)}
                      onDoubleClick={() => p.onOpen(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") p.onSelect(t.id)
                        if (p.locked || t.status === "Done" || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return
                        e.preventDefault()
                        p.onSlip(t.id, Math.max(0, (p.slip?.id === t.id ? p.slip.days : 0) + (e.key === "ArrowRight" ? 1 : -1)))
                      }}
                      title={`${t.ref} ${t.title}, ${span(t.start, t.end)}`}
                      aria-label={`${t.title}, ${long(t.start)} to ${long(t.end)}${critical ? ", critical" : ""}`}
                    />
                    {(note || label) && (
                      <span className="tag" data-flip={flip || undefined} data-note={note || undefined} style={flip ? { right: width - (t.milestone ? x(m?.from.start ?? t.start) + px / 2 - 11 : x(m?.from.start ?? t.start) - 5) } : { left: anchor }}>
                        {label} {note && <b data-holds={absorbed.has(t.id) || undefined}>{note}</b>}
                      </span>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
