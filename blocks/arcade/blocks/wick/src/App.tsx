import { useCallback, useEffect, useRef, useState } from "react"
import { advance, canRestart, type Game, newGame, pause, press } from "./game"
import { createPainter, type Painter } from "./render"
import { play, setSound } from "./sound"
import { type SaveState, useScores } from "./useScores"

type View = "ready" | "flying" | "paused" | "over"

const calmQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
const isCalm = () => calmQuery.matches
const lanterns = (n: number) => `${n} ${n === 1 ? "lantern" : "lanterns"}`

export function App() {
  const scores = useScores()
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const painter = useRef<Painter | null>(null)
  const game = useRef<Game>(null as unknown as Game)
  game.current ??= newGame(Date.now())
  // Lets the local test pilot see the course. Not part of the deployed build.
  if (import.meta.env.DEV) Object.assign(window, { wick: game })

  const [view, setView] = useState<View>("ready")
  const [score, setScore] = useState(0)
  const [newBest, setNewBest] = useState(false)
  const [sound, setSoundOn] = useState(false)
  const frame = useRef(0)
  const lastTime = useRef(0)
  const onScreen = useRef(true)

  const crashed = useRef<(score: number) => void>(() => {})
  crashed.current = finalScore => {
    const beaten = finalScore > 0 && (scores.best === null || finalScore > scores.best)
    // Without a known best there's no claiming a record, but the score is still offered to Notion.
    setNewBest(beaten && scores.best !== null)
    if (beaten) {
      play.best()
      scores.submit(finalScore)
    }
  }

  const tick = useCallback((now: number) => {
    frame.current = 0
    const g = game.current
    const elapsed = lastTime.current ? (now - lastTime.current) / 1000 : 0
    lastTime.current = now
    for (const event of advance(g, elapsed)) {
      if (event === "lit") {
        setScore(g.score)
        play.lit(g.score)
        painter.current?.burst(g, 14, 150)
      } else if (event === "crash") {
        play.crash()
        painter.current?.burst(g, 26, 230)
        crashed.current(g.score)
      } else if (event === "landed") {
        setView("over")
      }
    }
    painter.current?.draw(g, Math.min(0.05, elapsed))
    const settled = g.paused || (g.phase === "over" && g.phaseTime > 1.2) || (g.phase === "ready" && isCalm())
    if (!settled && onScreen.current && !document.hidden) frame.current = requestAnimationFrame(tick)
    else lastTime.current = 0
  }, [])

  const run = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(tick)
  }, [tick])

  const halt = useCallback(() => {
    if (pause(game.current)) setView("paused")
  }, [])

  const act = useCallback(() => {
    let g = game.current
    if (g.phase === "over") {
      if (!canRestart(g)) return
      g = game.current = newGame(Date.now(), g.birdX)
      painter.current?.clear()
      setScore(0)
    }
    if (press(g)) {
      play.flap()
      setView("flying")
      run()
    }
    stage.current?.focus({ preventScroll: true })
  }, [run])

  // Canvas size follows the block.
  useEffect(() => {
    const element = canvas.current!
    painter.current = createPainter(element, isCalm)
    const fit = () => {
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      painter.current!.resize(width, height)
      // Keep the bird clear of the left edge, with most of the stage ahead of it.
      if (game.current.phase === "ready") game.current = newGame(Date.now(), Math.min(250, (width / height) * 480 * 0.2))
      painter.current!.draw(game.current, 0)
      run()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [run])

  // Never keep flying when nobody can see or steer.
  useEffect(() => {
    const visible = () => (document.hidden ? halt() : run())
    const watcher = new IntersectionObserver(
      ([entry]) => {
        onScreen.current = entry.intersectionRatio > 0.25
        if (onScreen.current) run()
        else halt()
      },
      { threshold: [0, 0.25, 0.5] },
    )
    watcher.observe(stage.current!)
    document.addEventListener("visibilitychange", visible)
    window.addEventListener("blur", halt)
    return () => {
      watcher.disconnect()
      document.removeEventListener("visibilitychange", visible)
      window.removeEventListener("blur", halt)
    }
  }, [halt, run])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const onButton = event.target instanceof Element && event.target.closest("button")
      if (event.code === "ArrowUp" || (event.code === "Space" && !onButton)) {
        event.preventDefault() // Space and Up would otherwise scroll the Notion page.
        if (!event.repeat) act()
      } else if (event.code === "KeyP") {
        halt()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [act, halt])

  const toggleSound = async () => {
    setSoundOn(await setSound(!sound))
    stage.current?.focus({ preventScroll: true })
  }

  const { best } = scores
  const bestText = best !== null ? String(best) : scores.loading ? "…" : "–"

  return (
    <div
      ref={stage}
      className="stage"
      data-view={view}
      tabIndex={0}
      role="application"
      aria-label="Wick, a flying game. Press Space or Up to fly."
      onPointerDown={event => {
        if (event.button !== 0 || (event.target as Element).closest("button")) return
        event.preventDefault()
        act()
      }}
    >
      <canvas ref={canvas} aria-hidden="true" />

      <div className="hud">
        <p className="best">
          Best <strong>{bestText}</strong>
        </p>
        <button type="button" className="quiet" aria-pressed={sound} onClick={toggleSound}>
          {sound ? "Sound on" : "Sound off"}
        </button>
      </div>

      {(view === "flying" || view === "paused") && (
        <p className="score" key={isCalm() ? "score" : score} aria-hidden="true">
          {score}
        </p>
      )}

      {view === "ready" && (
        <section className="title">
          <h1>Wick</h1>
          <p>Light every lantern you fly past.</p>
          <button type="button" className="go" onClick={act}>
            Fly
          </button>
          <p className="hint">Click, tap or press Space</p>
          {scores.unavailable && <p className="notice">Scores can’t be loaded. You can still play.</p>}
          {scores.save.status !== "idle" && <SaveLine save={scores.save} retry={scores.submit} />}
        </section>
      )}

      {view === "paused" && (
        <section className="title">
          <h2>Paused</h2>
          <button type="button" className="go" onClick={act}>
            Keep flying
          </button>
        </section>
      )}

      {view === "over" && (
        <section className="result" aria-live="polite">
          <p className="verdict">{newBest ? "New best" : "Flight over"}</p>
          <p className="total">{score}</p>
          <p className="unit">{score === 1 ? "lantern lit" : "lanterns lit"}</p>
          {scores.save.status !== "idle" ? (
            <SaveLine save={scores.save} retry={scores.submit} />
          ) : (
            best !== null && <p className="save">{best > 0 ? `Your best is still ${best}` : "Light one to set a best"}</p>
          )}
          <NextRival standing={scores.standingFor(Math.max(score, best ?? 0))} />
          <button type="button" className="go" onClick={act}>
            Fly again
          </button>
        </section>
      )}
    </div>
  )
}

function SaveLine({ save, retry }: { save: SaveState; retry: (score: number) => void }) {
  if (save.status === "idle") return null
  if (save.status === "saving") return <p className="save">Saving {save.score} to Notion…</p>
  if (save.status === "saved") return <p className="save done">Saved to Notion</p>
  if (save.status === "kept") return <p className="save">Your best is still {save.best}</p>
  return (
    <p className="save failed">
      {lanterns(save.score)} not saved. {save.reason}{" "}
      <button type="button" className="link" onClick={() => retry(save.score)}>
        Save again
      </button>
    </p>
  )
}

function NextRival({ standing }: { standing: ReturnType<ReturnType<typeof useScores>["standingFor"]> }) {
  if (!standing) return null
  return (
    <p className="rank">
      {standing.next
        ? `${ordinal(standing.rank)} of ${standing.of}. Next: ${standing.next.pilot}, ${standing.next.lit}`
        : `1st of ${standing.of}. Nobody has lit more.`}
    </p>
  )
}

function ordinal(n: number) {
  const tail = n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")
  return `${n}${tail}`
}
