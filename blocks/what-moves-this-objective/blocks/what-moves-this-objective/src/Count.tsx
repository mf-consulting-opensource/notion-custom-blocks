import { useEffect, useRef, useState } from "react"
import { pct } from "./format"

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Counts to its value instead of jumping. Same as in the quarter block. */
export function Count({ value }: { value: number | null }) {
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
      const t = Math.min(1, Math.max(0, (now - began) / 450))
      const next = t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3)
      at.current = next
      setShown(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{pct(shown)}</>
}
