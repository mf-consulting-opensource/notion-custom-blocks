import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { pct, tenth, whole } from "./format"

export type Column = { id: string; label: string; share: number; saved: number; level: number }

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Counts to its value instead of jumping. */
export function Count({ value, format = pct }: { value: number | null; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value)
  const at = useRef(value)
  useEffect(() => {
    const from = at.current
    if (value === null || from === null || from === value || still()) {
      at.current = value
      setShown(value)
      return
    }
    const began = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, (now - began) / 600))
      const next = t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3)
      at.current = next
      setShown(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{shown === null ? "–" : format(shown)}</>
}

type Props = {
  columns: Column[]
  level: number | null
  savedLevel: number | null
  height: number
  selected?: string
  numbered?: boolean
  onSelect?: (id: string) => void
  /** Level 0–100 the selected column was dragged to. */
  onDrag?: (level: number) => void
  onStep?: (direction: 1 | -1) => void
  valueText?: string
}

/**
 * One tank per objective. Column width = weight, water height = progress, so the filled area is the
 * objective's progress. The line is where the water would stand if the walls between columns were gone.
 */
export function Tank({ columns, level, savedLevel, height, selected, numbered, onSelect, onDrag, onStep, valueText }: Props) {
  const changed = level !== null && savedLevel !== null && level !== savedLevel
  const toLevel = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.closest(".col")!.getBoundingClientRect()
    onDrag?.((1 - (e.clientY - box.top) / box.height) * 100)
  }
  const keys = (e: KeyboardEvent) => {
    const up = e.key === "ArrowUp" || e.key === "ArrowRight"
    if (!up && e.key !== "ArrowDown" && e.key !== "ArrowLeft") return
    e.preventDefault()
    onStep?.(up ? 1 : -1)
  }
  return (
    <div className="tank-wrap">
      <div className="tank-main">
        <div className="tank" style={{ height }}>
          {columns.map((c, i) => {
            const low = Math.min(c.saved, c.level)
            const high = Math.max(c.saved, c.level)
            const active = c.id === selected
            const water = (
              <>
                <span className="water" style={{ height: `${low}%` }} />
                <span className={c.level < c.saved ? "change loss" : "change"} style={{ bottom: `${low}%`, height: `${high - low}%` }} />
              </>
            )
            const className = `col${active ? " on" : ""}${selected && !active ? " off" : ""}`
            if (!onSelect) return <div key={c.id} className={className} style={{ flexGrow: c.share, flexBasis: 0 }}>{water}</div>
            return (
              <div key={c.id} className={className} style={{ flexGrow: c.share, flexBasis: 0 }}>
                {water}
                <button className="col-hit" aria-label={`${i + 1}. ${c.label}, ${whole(c.level)} done`} aria-pressed={active} title={c.label} onClick={() => onSelect(c.id)} />
                {active && onDrag && (
                  <span
                    className="handle" style={{ bottom: `${c.level}%` }}
                    role="slider" tabIndex={0} aria-orientation="vertical" aria-label={`Actual for ${c.label}`}
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(c.level)} aria-valuetext={valueText}
                    onKeyDown={keys}
                    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.dataset.drag = "1" }}
                    onPointerMove={e => { if (e.currentTarget.dataset.drag) toLevel(e) }}
                    onPointerUp={e => { delete e.currentTarget.dataset.drag }}
                    onPointerCancel={e => { delete e.currentTarget.dataset.drag }}
                  ><i /></span>
                )}
              </div>
            )
          })}
          {changed && <span className="line was" style={{ bottom: `${savedLevel}%` }} />}
          {level !== null && <span className={changed ? "line moved" : "line"} style={{ bottom: `${level}%` }} />}
        </div>
        {numbered && (
          <div className="col-numbers" aria-hidden="true">
            {columns.map((c, i) => <span key={c.id} className={c.id === selected ? "on" : ""} style={{ flexGrow: c.share, flexBasis: 0 }}>{i + 1}</span>)}
          </div>
        )}
      </div>
      <div className="gauge" style={{ height }}>
        <div className="reading" style={{ bottom: `clamp(0px, calc(${level ?? 0}% - 20px), ${height - 40}px)` }}>
          <strong><Count value={level} /></strong>
          {changed && <em>{level! > savedLevel! ? "+" : "−"}{tenth(Math.abs(level! - savedLevel!))} points</em>}
        </div>
      </div>
    </div>
  )
}
