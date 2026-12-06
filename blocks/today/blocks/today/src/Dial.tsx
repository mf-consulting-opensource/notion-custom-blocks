// The kitchen-timer dial: 60 ticks that go out one by one around a pressable face.
import type { ReactNode } from "react"

const TICKS = 60

type Props = {
  /** Share of the session left, 1 to 0. */
  left: number
  tone: "ready" | "running" | "paused" | "finished" | "done"
  onPress?: () => void
  label?: string
  children: ReactNode
}

export function Dial({ left, tone, onPress, label, children }: Props) {
  const gone = (1 - left) * TICKS
  return (
    <div className="dial" data-tone={tone}>
      <svg viewBox="0 0 400 400" aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => {
          const lit = tone === "done" ? 1 : Math.min(1, Math.max(0, i + 1 - gone))
          return (
            <g key={i} transform={`rotate(${i * 6} 200 200)`}>
              <rect className="tick-off" x="197" y="8" width="6" height="26" rx="3" />
              <rect className="tick-on" x="197" y="8" width="6" height="26" rx="3" style={{ opacity: lit, transitionDelay: tone === "done" ? `${i * 7}ms` : undefined }} />
            </g>
          )
        })}
      </svg>
      <button type="button" className="face" onClick={onPress} disabled={!onPress} aria-label={label} tabIndex={-1}>
        <span className="face-fill" aria-hidden="true" />
        <span className="face-content">{children}</span>
        <svg className="face-check" viewBox="0 0 100 100" aria-hidden="true">
          <path d="M28 52 L44 67 L73 35" pathLength="1" />
        </svg>
      </button>
    </div>
  )
}

/** Day progress in the same language: one segment per task. */
export function DayRing({ total, done }: { total: number; done: number }) {
  const n = Math.max(total, 1)
  const r = 42
  const gap = n === 1 ? 0 : 0.035
  return (
    <svg className="day-ring" viewBox="0 0 100 100" role="img" aria-label={`${done} of ${total} tasks done`}>
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx="50" cy="50" r={r} pathLength="1" className={i < done ? "seg on" : "seg"}
          strokeDasharray={`${1 / n - gap} ${1 - 1 / n + gap}`} strokeDashoffset={-(i / n + gap / 2)} />
      ))}
    </svg>
  )
}
