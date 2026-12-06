// "Pick time" popover: natural input (EN/DE) or day + time chips. Weekends are
// one-off exact times only (no queue slot).
import { useEffect, useRef, useState } from "react"
import { parseWhen } from "./lib/parse-when.ts"
import { Icon } from "./icons.tsx"
import { atDay, dayIdxOf, dayInfo, hm, longWhen, SCHEDULE, slotsOf, TZ } from "./time.ts"

type Props = {
  now: Date
  start: string | null
  taken: string[]
  moving: boolean
  onClose: () => void
  onConfirm: (at: string) => void
}

export function Picker({ now, start, taken, moving, onClose, onConfirm }: Props) {
  const base = start && Date.parse(start) > +now ? start : new Date(+now + 864e5).toISOString()
  const [dayIdx, setDayIdx] = useState(Math.max(0, dayIdxOf(base, now)))
  const [time, setTime] = useState(hm(base))
  const [text, setText] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])

  const di = dayInfo(dayIdx, now)
  const at = atDay(di, time)
  const slots = slotsOf(di.dow)
  const past = Date.parse(at) <= +now
  const clash = taken.some((t) => Date.parse(t) === Date.parse(at))
  const firstFree = (d: ReturnType<typeof dayInfo>) => slotsOf(d.dow).find((t) => Date.parse(atDay(d, t)) > +now && !taken.some((x) => Date.parse(x) === Date.parse(atDay(d, t))))

  const onText = (v: string) => {
    setText(v)
    const r = parseWhen(v, { now: now.toISOString(), timezone: TZ, schedule: SCHEDULE, taken })
    setErr(r && "err" in r ? r.err : null)
    if (r && "at" in r) {
      setDayIdx(dayIdxOf(r.at, now))
      setTime(hm(r.at))
    }
  }
  const confirm = () => {
    if (err || past) return
    onConfirm(at)
  }

  return (
    <div className="layer">
      <div className="scrim" onClick={onClose} />
      <div className="pk" role="dialog" aria-label="Pick a time">
        <div className="pk-in">
          <Icon name="clock" />
          <input
            ref={input}
            placeholder="wed 9:45 · sat 11 · morgen 8:30 · 2.12. 10:00"
            autoComplete="off"
            value={text}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                e.stopPropagation()
                confirm()
              }
              if (e.key === "Escape") onClose()
            }}
          />
        </div>
        <div className="pk-echo">
          {err ? (
            <span className="err"><Icon name="warn" /> {err}</span>
          ) : past ? (
            <span className="err"><Icon name="warn" /> {hm(at)} has passed — pick a later time</span>
          ) : (
            <><Icon name="arrow" /><b>{longWhen(at)}</b><span className="faint">{TZ}</span>{clash && <span className="pill">shares the slot</span>}</>
          )}
        </div>
        <div className="pk-sec">Day</div>
        <div className="days">
          {Array.from({ length: 7 }, (_, i) => {
            const d = dayInfo(i, now)
            const label = i === 0 ? "Today" : new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)))
            return (
              <button
                key={i}
                className={`day ${i === dayIdx ? "on" : ""} ${d.dow === 0 || d.dow === 6 ? "we" : ""}`}
                onClick={() => {
                  setDayIdx(i)
                  setText("")
                  setErr(null)
                  setTime(firstFree(d) ?? (d.dow === 0 || d.dow === 6 ? "10:00" : time))
                }}
              >
                {label}<b>{d.day}</b><span className={`q ${slotsOf(d.dow).length ? "" : "none"}`} />
              </button>
            )
          })}
        </div>
        <div className="pk-sec">{slots.length ? "Queue slot · or any time" : "Weekend · one-off at an exact time"}</div>
        <div className="times">
          {slots.map((t) => {
            const s = atDay(di, t)
            const tk = taken.some((x) => Date.parse(x) === Date.parse(s))
            const gone = Date.parse(s) <= +now
            return (
              <button key={t} className={`tchip ${time === t ? "on" : ""}`} disabled={gone || tk} title={tk ? "Taken" : gone ? "Passed" : "Queue slot"} onClick={() => { setTime(t); setText(""); setErr(null) }}>
                {t}{tk && <small> taken</small>}
              </button>
            )
          })}
          <span className={`tchip ${slots.includes(time) ? "" : "on"}`}>
            <Icon name="clock" />
            <input type="time" value={time} onChange={(e) => { if (e.target.value) { setTime(e.target.value); setText(""); setErr(null) } }} />
          </span>
        </div>
        <div className="pk-foot">
          {moving ? "Moves it in the queue" : slots.includes(time) ? "Queue slot" : "One-off · exact time"}
          <span className="sp" />
          <button className="btn sm" onClick={onClose}>Cancel</button>
          <button className="btn primary sm" disabled={past || Boolean(err)} onClick={confirm}>{moving ? "Move" : "Schedule"} <kbd>↵</kbd></button>
        </div>
      </div>
    </div>
  )
}
