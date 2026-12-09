// Hand-drawn line glyphs. currentColor, 1.6 stroke, round caps: one family for the whole page.
import type { Sky } from "./weather.ts"

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const

export const Check = ({ done }: { done: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <circle cx="12" cy="12" r="9.2" {...P} opacity={done ? 0 : 0.85} />
    <circle cx="12" cy="12" r="10" fill="currentColor" opacity={done ? 0.95 : 0} className="check-fill" />
    <path d="M7.6 12.4l3 3 5.8-6.4" {...P} strokeWidth={2} stroke={done ? "var(--ink-on-accent)" : "currentColor"} opacity={done ? 1 : 0} className="check-mark" />
  </svg>
)
export const Target = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <circle cx="12" cy="12" r="8" {...P} />
    <circle cx="12" cy="12" r="3.6" {...P} />
    <circle cx="12" cy="12" r="0.9" fill="currentColor" />
  </svg>
)
export const OpenRow = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M9 6h9v9M18 6L7 17" {...P} />
  </svg>
)
export const Next = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
    <path d="M9 6l6 6-6 6" {...P} />
  </svg>
)
export const ListIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M9 7h10M9 12h10M9 17h10" {...P} />
    <circle cx="5" cy="7" r="1" fill="currentColor" />
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <circle cx="5" cy="17" r="1" fill="currentColor" />
  </svg>
)
export const Close = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M6 6l12 12M18 6L6 18" {...P} />
  </svg>
)

const Sun = () => (
  <g>
    <circle cx="12" cy="12" r="4.2" {...P} />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <path key={a} d="M12 2.6v2.2" {...P} transform={`rotate(${a} 12 12)`} />
    ))}
  </g>
)
const Moon = () => <path d="M15.5 3.8a8.4 8.4 0 1 0 4.7 12.9A7 7 0 0 1 15.5 3.8z" {...P} />
const Cloud = ({ y = 0 }: { y?: number }) => (
  <path d={`M7.2 ${18 + y}h9.6a3.9 3.9 0 0 0 .4-7.8 5.4 5.4 0 0 0-10.3 1.5A3.2 3.2 0 0 0 7.2 ${18 + y}z`} {...P} />
)

export function SkyGlyph({ sky, isDay, size = 34 }: { sky: Sky; isDay: boolean; size?: number }) {
  const body = (() => {
    switch (sky) {
      case "clear":
        return isDay ? <Sun /> : <Moon />
      case "partly":
        return (
          <>
            <g transform="translate(-3.5 -3.5) scale(0.75)">{isDay ? <Sun /> : <Moon />}</g>
            <g transform="translate(2.5 1.5) scale(0.85)"><Cloud /></g>
          </>
        )
      case "cloudy":
        return <Cloud y={-1} />
      case "fog":
        return (
          <>
            <Cloud y={-4} />
            <path d="M5 18h14M7 21h10" {...P} />
          </>
        )
      case "drizzle":
      case "rain":
        return (
          <>
            <Cloud y={-4} />
            <path d={sky === "rain" ? "M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" : "M9 18v1.4M13 18v1.4M16.5 18v1.4"} {...P} />
          </>
        )
      case "snow":
        return (
          <>
            <Cloud y={-4} />
            {[8.5, 12.5, 16.5].map((x) => <circle key={x} cx={x} cy={19.4} r={0.9} fill="currentColor" />)}
          </>
        )
      case "storm":
        return (
          <>
            <Cloud y={-4} />
            <path d="M12.6 16.5l-2 3h3l-2 3" {...P} />
          </>
        )
    }
  })()
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {body}
    </svg>
  )
}
