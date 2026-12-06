// Puts the engine on a canvas that fills its space, and turns pointer, wheel and keys into walking and touching.
import { useEffect, useRef, type RefObject } from "react"
import { Engine } from "./scene/engine.ts"

type Props = {
  engine: RefObject<Engine | null>
  onReady: () => void
  onFail: () => void
  walk: number
  farthest: number
  canWalk: boolean
  onWalk: (day: number) => void
  onTouch: (id: string | null) => void
}

export function Scene({ engine, onReady, onFail, ...rest }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = useRef(rest)
  now.current = rest

  useEffect(() => {
    const c = canvas.current!
    let e: Engine
    try {
      e = new Engine(c)
    } catch (error) {
      console.error(error)
      onFail()
      return
    }
    engine.current = e
    Object.assign(window, { grove: e })
    const motion = matchMedia("(prefers-reduced-motion: reduce)")
    const calm = () => {
      e.still = motion.matches
      e.stop()
      e.start()
    }
    calm()
    motion.addEventListener("change", calm)
    onReady()

    let at = 0 // where the walk is heading, between days while you move
    let settle = 0 as unknown as ReturnType<typeof setTimeout>
    const go = (d: number) => {
      const { farthest, canWalk, onWalk } = now.current
      if (!canWalk) return
      at = Math.min(farthest, Math.max(0, at + d))
      e.setWalk(at)
      onWalk(Math.round(at))
      clearTimeout(settle)
      settle = setTimeout(() => {
        at = Math.round(at)
        e.setWalk(at)
      }, 350)
    }
    const sync = () => (at = Math.abs(at - now.current.walk) > 0.5 ? now.current.walk : at)

    let drag: { x: number; y: number; moved: number } | null = null
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault()
      sync()
      go(Math.max(-0.6, Math.min(0.6, -(ev.deltaY + ev.deltaX) / 320)))
    }
    const down = (ev: PointerEvent) => {
      sync()
      drag = { x: ev.clientX, y: ev.clientY, moved: 0 }
      c.setPointerCapture(ev.pointerId)
    }
    const move = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect()
      e.setPointer(((ev.clientX - r.left) / r.width) * 2 - 1, ((ev.clientY - r.top) / r.height) * 2 - 1)
      if (!drag) {
        const id = now.current.canWalk ? e.pick(ev.clientX - r.left, ev.clientY - r.top) : null
        c.style.cursor = id ? "pointer" : now.current.canWalk ? "grab" : "default"
        return
      }
      const dy = ev.clientY - drag.y
      drag.moved += Math.abs(dy) + Math.abs(ev.clientX - drag.x)
      drag.x = ev.clientX
      drag.y = ev.clientY
      if (drag.moved > 6) {
        c.style.cursor = "grabbing"
        go(dy / 90)
      }
    }
    const up = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect()
      if (drag && drag.moved <= 6 && now.current.canWalk) now.current.onTouch(e.pick(ev.clientX - r.left, ev.clientY - r.top))
      drag = null
    }
    const key = (ev: KeyboardEvent) => {
      const step = { ArrowUp: 1, ArrowLeft: 1, ArrowDown: -1, ArrowRight: -1 }[ev.key]
      if (!step || (ev.target as HTMLElement).closest?.("[role=radiogroup]")) return
      ev.preventDefault()
      sync()
      at = Math.round(at)
      go(step)
    }
    const cancel = () => (drag = null)
    const lost = (ev: Event) => {
      ev.preventDefault()
      e.stop()
    }
    // A lost GPU context takes everything with it; starting over is quick and the rows hold all state.
    const back = () => location.reload()
    c.addEventListener("wheel", wheel, { passive: false })
    c.addEventListener("pointerdown", down)
    c.addEventListener("pointermove", move)
    c.addEventListener("pointerup", up)
    c.addEventListener("pointercancel", cancel)
    c.addEventListener("webglcontextlost", lost)
    c.addEventListener("webglcontextrestored", back)
    window.addEventListener("keydown", key)
    return () => {
      motion.removeEventListener("change", calm)
      window.removeEventListener("keydown", key)
      c.removeEventListener("webglcontextrestored", back)
      clearTimeout(settle)
      engine.current = null
      e.dispose()
    }
  }, [])

  return <canvas ref={canvas} className="scene" aria-hidden="true" />
}
