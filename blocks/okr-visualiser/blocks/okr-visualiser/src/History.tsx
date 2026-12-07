import { useLayoutEffect, useRef, useState } from "react"
import { openRow, type History as HistoryData, type KeyResult } from "./data"
import { num, plural, shortDay, signed, withUnit } from "./format"

const H = 210
const PAD = { top: 16, right: 14, bottom: 30, left: 54 }
const FIRST = 4

export function History({ kr, history }: { kr: KeyResult; history: HistoryData }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  useLayoutEffect(() => {
    if (!box.current) return
    const el = box.current
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const items = history.status === "ready" ? history.items.filter(c => c.value !== null && c.date) : []
  const values = items.flatMap(c => [c.value!, ...(c.target === null ? [] : [c.target])]).concat(kr.start ?? [], kr.target ?? [])
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const t = (stamp: string) => Date.parse(`${stamp.length > 10 ? stamp : `${stamp}T00:00:00`}Z`)
  const from = items.length ? t(items[0].stamp) : 0
  const to = items.length ? t(items.at(-1)!.stamp) : 1
  const x = (stamp: string) => PAD.left + (to === from ? 0.5 : (t(stamp) - from) / (to - from)) * (width - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + (1 - (v - min) / span) * (H - PAD.top - PAD.bottom)
  const line = items.map((c, i) => `${i ? "L" : "M"}${x(c.stamp).toFixed(1)},${y(c.value!).toFixed(1)}`).join("")
  // The target as it stood at each check-in, so an old point is read against its own target.
  const goal = items.map((c, i) => {
    const v = y(c.target ?? kr.target ?? min).toFixed(1)
    return i ? `H${x(c.stamp).toFixed(1)}V${v}` : `M${PAD.left},${v}H${x(c.stamp).toFixed(1)}`
  }).join("") + `H${width - PAD.right}`

  const latest = [...items].reverse()
  const shown = all ? latest : latest.slice(0, FIRST)
  return (
    <section className="history" aria-label="Check-in history">
      <h3>Check-ins</h3>
      <div ref={box} className="chart">
        {history.status === "loading" && <p className="quiet pad">Reading check-ins…</p>}
        {history.status === "error" && <p className="problem" role="alert">The check-ins could not be read. {history.message}</p>}
        {history.status === "ready" && !items.length && <p className="quiet pad">No check-ins yet. The first one you save shows up here.</p>}
        {items.length > 0 && width > 0 && (
          <svg width={width} height={H} role="img" aria-label={`${kr.name}: ${plural(items.length, "check-in")}, from ${num(items[0].value)} to ${num(items.at(-1)!.value)}, target ${num(kr.target)}`}>
            <line className="axis" x1={PAD.left} x2={width - PAD.right} y1={y(kr.start ?? min)} y2={y(kr.start ?? min)} />
            {kr.start !== null && <text x={PAD.left - 10} y={y(kr.start) + 5} textAnchor="end">{num(kr.start)}</text>}
            <path className="goal" d={goal} />
            {kr.target !== null && kr.target !== kr.start && <text className="goal-label" x={PAD.left - 10} y={y(kr.target) + 5} textAnchor="end">{num(kr.target)}</text>}
            <path className="trend" d={line} />
            {items.map((c, i) => (
              <circle key={c.id} className={i === items.length - 1 ? "dot last" : "dot"} cx={x(c.stamp)} cy={y(c.value!)} r={c.id === hover ? 8 : i === items.length - 1 ? 7 : 4.5}
                onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)}>
                <title>{`${shortDay(c.date)}: ${withUnit(c.value, kr.unit)}${c.note ? `. ${c.note}` : ""}`}</title>
              </circle>
            ))}
            <text x={PAD.left} y={H - 6}>{shortDay(items[0].date)}</text>
            {items.length > 1 && <text x={width - PAD.right} y={H - 6} textAnchor="end">{shortDay(items.at(-1)!.date)}</text>}
          </svg>
        )}
      </div>
      <ol className="checkins">
        {shown.map(c => {
          const before = items[items.indexOf(c) - 1]
          return (
            <li key={c.id}>
              <button className={c.id === hover ? "on" : ""} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)}
                onClick={() => void openRow(c.page).then(setOpenError)} title="Open this check-in in Notion">
                <span className="when">{shortDay(c.date)}</span>
                <span className="value">{num(c.value)}</span>
                <span className="delta">{before ? (c.value === before.value ? "same" : signed(Number((c.value! - before.value!).toFixed(3)))) : "first"}</span>
                <span className="note">{c.note}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {latest.length > FIRST && <button className="plain" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${latest.length} check-ins`}</button>}
      {openError && <p className="problem" role="alert">Notion did not open the check-in. {openError}</p>}
      {history.status === "ready" && !history.complete && <p className="problem">Only the first 999 check-ins were read.</p>}
    </section>
  )
}
