import { NotionPage } from "@notionhq/custom-blocks/pages"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { addDays, localDay, dayMonth, weekday } from "./dates.ts"
import { dayMinutes, growthNow, plantKey, seedFrom, speciesFor, streak, treeFor, type Tree } from "./grove.ts"
import { sceneDays, sceneTrees } from "./layout.ts"
import { Scene } from "./Scene.tsx"
import type { Engine } from "./scene/engine.ts"
import { momentDate, MOMENTS, type Moment } from "./scene/light.ts"
import { clock, elapsedSeconds, LENGTHS, phase, remainingSeconds } from "./session.ts"
import { Sound } from "./sound.ts"
import { changes, type Task } from "./task.ts"
import { useTasks } from "./tasks.ts"
import { useTrees } from "./trees.ts"

type Planted = { key: string; name: string; before: number; after: number }
type Problem = { message: string; retry: () => void }

const noon = (day: string) => new Date(`${day}T12:00:00Z`)
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

export function App() {
  const [now, setNow] = useState(() => Date.now())
  const today = localDay(new Date(now))
  const store = useTasks(today)
  const grove = useTrees()
  const { tasks, save } = store

  const engine = useRef<Engine | null>(null)
  const [ready, setReady] = useState(false)
  const [unable, setUnable] = useState(false)
  const [walk, setWalk] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [growing, setGrowing] = useState<string | null>(null)
  const [planted, setPlanted] = useState<Planted | null>(null)
  const [touched, setTouched] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const [moment, setMoment] = useState<Moment>("now")
  const [loud, setLoud] = useState(false)
  const sound = useRef<Sound | null>(null)
  sound.current ??= new Sound()
  useEffect(() => () => sound.current?.close(), [])

  const task = tasks.find((t) => t.key === growing) ?? null
  const live = tasks.some((t) => phase(t.session, now) === "Running")
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), live ? 200 : 5000)
    return () => clearInterval(t)
  }, [live])

  // Coming back while a session runs lands on that tree, at its true size.
  const restored = useRef(false)
  const jump = useRef(true)
  const loaded = !store.loading && !grove.loading
  useEffect(() => {
    if (restored.current || !loaded || store.failure) return
    restored.current = true
    const running = tasks.find((t) => t.session && t.session.state !== "Paused")
    if (running) setGrowing(running.key)
    requestAnimationFrame(() => (jump.current = false))
  }, [loaded, store.failure, tasks])

  // Write Finished once when the time is up, exactly as Today does.
  const settled = useRef<string | null>(null)
  useEffect(() => {
    const due = tasks.find((t) => t.session?.state === "Running" && phase(t.session, now) === "Finished")
    if (!due || busy || document.visibilityState !== "visible") return
    const id = `${due.key}:${due.session!.startedMs}`
    if (settled.current === id) return
    settled.current = id
    void save(due, changes.settle(due, now))
  }, [tasks, now, busy, save])

  // ---- the scene follows the rows ----

  /** The tree that is growing has no finished row yet, so it is drawn from the task. */
  const seedling = useMemo<Tree | null>(() => {
    if (!task) return null
    const key = plantKey(task.key, today)
    const standing = grove.trees.find((t) => t.key === key)
    const minutes = dayMinutes(task, grove.trees, today) + (task.session?.minutes ?? 0)
    return standing
      ? { ...standing, minutes: Math.max(standing.minutes, minutes) }
      : { page: null, key, name: task.title, species: speciesFor(task.area), seed: seedFrom(key), day: today, time: "99", minutes, growth: 0, finished: false, waterings: 0, wateredOn: null, task: task.key }
  }, [task, grove.trees, today])

  const shown = useMemo(() => (seedling ? [...grove.trees.filter((t) => t.key !== seedling.key), seedling] : grove.trees), [grove.trees, seedling])
  const days = useMemo(() => sceneDays(shown, today), [shown, today])
  const farthest = days.length - 1

  useEffect(() => {
    if (!ready || !loaded) return
    engine.current!.setTrees(sceneTrees(shown, today))
    engine.current!.setDays(days)
  }, [ready, loaded, shown, days, today])

  const current = useRef({ task, trees: grove.trees })
  current.current = { task, trees: grove.trees }
  const growKey = seedling?.key ?? null
  const resting = task ? phase(task.session, now) === "Paused" : false
  useEffect(() => {
    const e = engine.current
    if (!ready || !loaded || !e) return
    e.setGrowing(
      growKey
        ? {
            id: growKey,
            resting,
            growth: () => {
              const { task: t, trees } = current.current
              if (!t) return 1
              const day = localDay(new Date())
              const standing = trees.find((x) => x.key === growKey)?.growth ?? 0
              if (!t.session) return standing
              return Math.max(standing, growthNow(dayMinutes(t, trees, day), t.session, Date.now()))
            },
          }
        : null,
      jump.current,
    )
  }, [ready, loaded, growKey, resting])

  useEffect(() => {
    const e = engine.current
    if (!e) return
    e.clock = () => momentDate(moment, new Date())
  }, [ready, moment])

  const ink = useInk(engine, ready, moment, now)
  const goTo = useCallback((day: number) => {
    setWalk(day)
    engine.current?.setWalk(day)
  }, [])

  // ---- what you can do ----

  async function openRow(id: string) {
    setProblem(null)
    const result = await openPage(NotionPage.fromId(id), { mode: "side_peek" })
    if (result.status === "error") setProblem({ message: result.error.message, retry: () => void openRow(id) })
  }

  async function attempt<T extends { ok: boolean }>(work: () => Promise<T | { ok: false; message: string }>): Promise<void> {
    setBusy(true)
    setProblem(null)
    const result = await work()
    setBusy(false)
    if (!result.ok) setProblem({ message: `Not saved. ${(result as { message: string }).message}`, retry: () => void attempt(work) })
  }

  const begin = (t: Task, change: (at: number) => ReturnType<typeof changes.start>) =>
    attempt(async () => {
      const other = tasks.find((o) => o.key !== t.key && phase(o.session, Date.now()) === "Running")
      if (other) {
        const r = await save(other, changes.pause(other, Date.now()))
        if (!r.ok) return r
      }
      goTo(0)
      setGrowing(t.key)
      setTouched(null)
      const at = Date.now()
      setNow(at)
      const r = await save(t, change(at))
      if (r.ok) {
        setChosen(null)
        sound.current!.begin()
      } else if (!t.session) setGrowing(null)
      return r
    })

  /** The tree first, then the task. If the second write fails, trying again finds the same tree. */
  function finish(t: Task) {
    const at = Date.now()
    const before = streak(grove.trees, today).days
    const tree = treeFor(t, grove.trees, at, true)
    return attempt(async () => {
      const put = await grove.plant(tree)
      if (!put.ok) return put
      if (t.status !== "Done") {
        const r = await save(t, changes.complete(t, at))
        if (!r.ok) return r
      }
      const after = streak([...grove.trees.filter((x) => x.key !== tree.key), put.tree], tree.day).days
      setPlanted({ key: tree.key, name: t.title, before, after })
      setGrowing(null)
      setChosen(null)
      sound.current!.planted()
      // One frame later the tree stands in the grove under its own row.
      setTimeout(() => engine.current?.celebrate(tree.key), 60)
      return put
    })
  }

  /** Stopping early keeps the tree as it is now. A few seconds are not a tree yet. */
  function stopHere(t: Task) {
    const at = Date.now()
    const enough = t.session && elapsedSeconds(t.session, at) >= 10
    const tree = treeFor(t, grove.trees, at, false)
    return attempt(async () => {
      if (enough) {
        const put = await grove.plant(tree)
        if (!put.ok) return put
      }
      const r = await save(t, changes.endSession(t, at))
      if (r.ok) setGrowing(null)
      return r
    })
  }

  const run = streak(grove.trees, today)
  const tree = touched ? grove.trees.find((t) => t.key === touched) : undefined
  const hereDay = addDays(today, -walk)
  const failure = store.failure ?? grove.failure
  const quiet = Boolean(task)

  const label = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const e = engine.current
    if (!e) return
    e.onFrame = () => {
      const el = label.current
      if (!el || !touched) return
      const p = e.topOf(touched)
      const w = el.offsetWidth, h = el.offsetHeight
      el.style.visibility = p ? "visible" : "hidden"
      if (p) el.style.transform = `translate(${Math.round(Math.min(innerWidth - w - 12, Math.max(12, p.x - w / 2)))}px, ${Math.round(Math.min(innerHeight - h - 70, Math.max(12, p.y - h - 14)))}px)`
    }
  }, [ready, touched])

  return (
    <main className="grove" data-ink={ink} data-quiet={quiet}>
      <Scene engine={engine} onReady={() => setReady(true)} onFail={() => setUnable(true)} walk={walk} farthest={farthest} canWalk={!quiet && loaded}
        onWalk={(d) => { if (d === walk) return; setWalk(d); setPlanted(null); setChosen(null); setTouched(null) }} onTouch={(id) => { setTouched(id); if (id) setPlanted(null) }} />
      <div className="veil" data-gone={loaded && ready} />

      {unable ? (
        <Words><h1>The grove can’t be drawn here</h1><p className="soft">This browser has no WebGL 2. Your tasks and trees are safe in Notion.</p></Words>
      ) : failure && !tasks.length && !grove.trees.length ? (
        <Words alert><h1>Can’t reach the grove</h1><p className="soft">{failure}</p></Words>
      ) : !loaded ? (
        <Words><p className="soft" aria-busy="true">Walking to the grove…</p></Words>
      ) : task ? (
        <Company key={task.key} task={task} now={now} busy={busy}
          onRest={() => void attempt(() => save(task, changes.pause(task, Date.now())))}
          onGoOn={() => void begin(task, (at) => changes.resume(task, at) as ReturnType<typeof changes.start>)}
          onFinish={() => void finish(task)} onStop={() => void stopHere(task)} />
      ) : planted ? (
        <Words key="planted">
          <div className="planted" aria-live="polite">
            <Roll from={planted.before} to={planted.after} />
            <p className="run">{planted.after === 1 ? "day, a new beginning" : "days in a row"}</p>
            <p className="what">{planted.name}</p>
            <div className="do">
              <button type="button" className="main" onClick={() => setPlanted(null)}>Back to today</button>
              <button type="button" onClick={() => { const p = grove.trees.find((t) => t.key === planted.key)?.page; if (p) void openRow(p) }}>Open its row</button>
            </div>
          </div>
        </Words>
      ) : walk > 0 ? (
        <Words key="past">
          <h1>{walk === 1 ? "Yesterday" : weekday(noon(hereDay))}</h1>
          <p className="date">{dayMonth(noon(hereDay))}</p>
          <Past trees={grove.trees.filter((t) => t.day === hereDay)} touched={touched} onTouch={setTouched} />
        </Words>
      ) : (
        <Words key="today">
          <h1>{weekday(new Date(now))}</h1>
          <p className="date">{dayMonth(new Date(now))}</p>
          <ul className="tasks" data-choosing={Boolean(chosen)}>
            {tasks.filter((t) => t.status !== "Done").map((t) => (
              <Choice key={t.key} task={t} now={now} busy={busy} open={chosen === t.key} onOpen={() => { setChosen(chosen === t.key ? null : t.key); setTouched(null) }}
                onBegin={(m) => void begin(t, (at) => changes.start(t, m, at))} onReturn={() => { setTouched(null); setGrowing(t.key) }} />
            ))}
            {tasks.filter((t) => t.status === "Done").map((t) => {
              const its = grove.trees.find((x) => x.key === plantKey(t.key, today) && x.finished)
              return (
                <li key={t.key} className="done">
                  {its ? (
                    <button type="button" className="line" onClick={() => setTouched(its.key)}><Leaf /><span>{t.title}</span></button>
                  ) : (
                    <button type="button" className="line" disabled={busy} onClick={() => void finish(t)} aria-label={`Plant a tree for ${t.title}`}><SeedMark /><span>{t.title}</span><em>Plant</em></button>
                  )}
                </li>
              )
            })}
          </ul>
          {tasks.length === 0 && <p className="soft">Nothing planned for today.</p>}
          {store.truncated && <p className="soft">Showing the first {store.truncated} tasks.</p>}
        </Words>
      )}

      {tree && !quiet && (
        <div className="label" ref={label} role="group" aria-label={tree.name}>
          <p className="label-name">{tree.name}</p>
          <p className="label-more">{tree.species}, {tree.minutes > 0 ? `${tree.minutes} min` : "no timer"}{tree.finished ? "" : ", still young"}</p>
          <div className="do">
            <button type="button" disabled={busy || tree.wateredOn === today || !tree.page} onClick={() => {
              engine.current?.water(tree.key)
              sound.current!.drops()
              void attempt(() => grove.water(tree, today))
            }}>{tree.wateredOn === today ? "Watered today" : "Water"}</button>
            <button type="button" disabled={!tree.page} onClick={() => tree.page && void openRow(tree.page)}>Open row</button>
          </div>
        </div>
      )}

      {loaded && !unable && !quiet && (
        <footer>
          {!planted && (
            <p className="streak"><strong>{run.days}</strong> {run.days === 1 ? "day" : "days"} in a row</p>
          )}
          <nav aria-label="Walk through the days">
            <button type="button" disabled={walk >= farthest} onClick={() => { setPlanted(null); setChosen(null); goTo(Math.min(farthest, walk + 1)) }}><Arrow back />Earlier</button>
            {walk > 0 && <button type="button" onClick={() => goTo(Math.max(0, walk - 1))}>Later<Arrow /></button>}
            {walk > 1 && <button type="button" onClick={() => { setTouched(null); goTo(0) }}>Today</button>}
          </nav>
        </footer>
      )}

      {!unable && (
        <div className="corner">
          <button type="button" onClick={() => setMoment(MOMENTS[(MOMENTS.indexOf(moment) + 1) % MOMENTS.length])} aria-label={`Light: ${moment}. Change`} title="Light">
            <SunMark />{moment !== "now" && <span>{moment}</span>}
          </button>
          <button type="button" aria-pressed={loud} aria-label="Sound" title="Sound" onClick={() => { if (loud) sound.current!.off(); else sound.current!.on(); setLoud(!loud) }}><SoundMark on={loud} /></button>
        </div>
      )}

      {problem && (
        <div className="problem" role="alert"><span>{problem.message}</span><button type="button" onClick={problem.retry}>Try again</button></div>
      )}
      <Frames engine={engine} />
      {grove.truncated && <p className="sr">Showing the latest 999 trees.</p>}
    </main>
  )
}

const Words = ({ children, alert }: { children: ReactNode; alert?: boolean }) => <section className="words" role={alert ? "alert" : undefined}>{children}</section>

function Choice({ task, now, open, busy, onOpen, onBegin, onReturn }: { task: Task; now: number; open: boolean; busy: boolean; onOpen: () => void; onBegin: (minutes: number) => void; onReturn: () => void }) {
  const [minutes, setMinutes] = useState(25)
  const p = phase(task.session, now)
  return (
    <li data-open={open}>
      <button type="button" className="line" aria-expanded={p === "Ready" ? open : undefined} onClick={p === "Ready" ? onOpen : onReturn}>
        <SeedMark /><span>{task.title}</span>
        {p !== "Ready" && <em>{p === "Finished" ? "grown" : `${p === "Paused" ? "resting " : ""}${clock(remainingSeconds(task.session!, now))}`}</em>}
      </button>
      <div className="open" inert={!open}>
        <div>
          {task.note && <p className="note">{task.note}</p>}
          <div className="lengths" role="radiogroup" aria-label="Minutes">
            {LENGTHS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={m === minutes} onClick={() => setMinutes(m)}>{m}</button>
            ))}
            <span>min</span>
          </div>
          <div className="do"><button type="button" className="main" disabled={busy} onClick={() => onBegin(minutes)}>Plant the seed</button></div>
        </div>
      </div>
    </li>
  )
}

/** While a tree grows there is almost nothing else. The words come back when you move. */
function Company({ task, now, busy, onRest, onGoOn, onFinish, onStop }: { task: Task; now: number; busy: boolean; onRest: () => void; onGoOn: () => void; onFinish: () => void; onStop: () => void }) {
  const p = phase(task.session, now)
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let t = setTimeout(() => setAwake(false), 5000)
    const stir = () => {
      setAwake(true)
      clearTimeout(t)
      t = setTimeout(() => setAwake(false), 3500)
    }
    for (const e of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(e, stir)
    return () => {
      clearTimeout(t)
      for (const e of ["pointermove", "pointerdown", "keydown"]) window.removeEventListener(e, stir)
    }
  }, [])
  return (
    <section className="company" data-awake={awake || p !== "Running"} data-phase={p} aria-label="Focus">
      <h1>{task.title}</h1>
      <p className="time" role="timer" aria-live="off">{p === "Finished" ? "Fully grown" : task.session ? clock(remainingSeconds(task.session, now)) : ""}</p>
      <div className="do">
        {p === "Running" && <button type="button" disabled={busy} onClick={onRest}>Rest</button>}
        {p === "Paused" && <button type="button" className="main" disabled={busy} onClick={onGoOn}>Go on</button>}
        <button type="button" className={p === "Finished" ? "main" : ""} disabled={busy} onClick={onFinish}>{busy && p === "Finished" ? "Planting…" : "Task done"}</button>
        <button type="button" disabled={busy} onClick={onStop}>{p === "Finished" ? "Not done yet" : "Stop for now"}</button>
      </div>
    </section>
  )
}

function Past({ trees, touched, onTouch }: { trees: Tree[]; touched: string | null; onTouch: (key: string) => void }) {
  if (!trees.length) return <p className="soft">A day off. The meadow kept growing.</p>
  const minutes = Math.round(trees.reduce((n, t) => n + t.minutes, 0))
  return (
    <>
      <ul className="tasks">
        {[...trees].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")).map((t) => (
          <li key={t.key} data-on={t.key === touched}><button type="button" className="line" onClick={() => onTouch(t.key)}><Leaf /><span>{t.name}</span></button></li>
        ))}
      </ul>
      <p className="soft">{plural(minutes, "minute")} of focus</p>
    </>
  )
}

/** The number turns over once, when the lamp on the path lights. */
function Roll({ from, to }: { from: number; to: number }) {
  const [n, setN] = useState(from)
  useEffect(() => {
    const t = setTimeout(() => setN(to), 1900)
    return () => clearTimeout(t)
  }, [to])
  return <p className="big" key={n} data-new={n !== from}>{n}</p>
}

/** Dark ink by day, light ink from dusk on. Follows the light in the scene. */
function useInk(engine: { current: Engine | null }, ready: boolean, moment: Moment, now: number) {
  const [ink, setInk] = useState<"dark" | "light">("light")
  useEffect(() => {
    const t = setTimeout(() => engine.current && setInk(engine.current.light.ink), 120)
    return () => clearTimeout(t)
  }, [engine, ready, moment, Math.floor(now / 30000)])
  return ink
}

/** Press F for the measured frame times of the last ten seconds. Off screen otherwise. */
function Frames({ engine }: { engine: { current: Engine | null } }) {
  const [text, setText] = useState<string | null>(null)
  const on = text !== null
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "f" || e.metaKey || e.ctrlKey || e.altKey || !engine.current) return
      engine.current.stats.frames.length = 0
      setText((t) => (t === null ? "Measuring…" : null))
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [engine])
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => {
      const e = engine.current, f = [...(e?.stats.frames ?? [])].sort((a, b) => a - b)
      if (!e || !f.length) return
      const at = (q: number) => f[Math.min(f.length - 1, Math.floor(f.length * q))].toFixed(1)
      setText(`${f.length} frames, median ${at(0.5)} ms, 95% ${at(0.95)} ms, worst ${at(1)} ms, over 25 ms: ${f.filter((x) => x > 25).length}. Page ${innerWidth}x${innerHeight}, drawn at ${e.stats.scale.toFixed(2)} of ${devicePixelRatio}`)
    }, 1000)
    return () => clearInterval(t)
  }, [on, engine])
  return on ? <p className="frames">{text}</p> : null
}

const Leaf = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 19C4 10 10 5 20 4c0 10-5 16-13 14M5 20c2-5 5-8 9-10" /></svg>
const SeedMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M12 5c4 3 5.500 6 5.500 8.500a5.500 5.500 0 0 1-11 0C6.500 11 8 8 12 5Z" /></svg>
const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d={back ? "M12 19V6M6.500 11 12 5.500 17.500 11" : "M12 5v13M6.500 13 12 18.500 17.500 13"} /></svg>
const SunMark = () => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM12 3v1.500M12 19.500V21M3 12h1.500M19.500 12H21M5.600 5.600l1 1M17.400 17.400l1 1M5.600 18.400l1-1M17.400 6.600l1-1" /></svg>
const SoundMark = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" className="mark" aria-hidden="true"><path d="M5 10v4h3l4 3.500v-11L8 10Z" />{on ? <path d="M15 9.500c1.500 1.500 1.500 3.500 0 5M17.500 7c3 3 3 7 0 10" /> : <path d="m15.500 10 4.500 4.500M20 10l-4.500 4.500" />}</svg>
