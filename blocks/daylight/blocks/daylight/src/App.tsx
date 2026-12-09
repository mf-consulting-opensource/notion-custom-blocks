import { openPage } from "@notionhq/custom-blocks/navigation"
import { NotionPage } from "@notionhq/custom-blocks/pages"
import { useUserName, useViewer } from "@notionhq/custom-blocks/react"
import type { NotionUser } from "@notionhq/custom-blocks/users"
import { useCallback, useEffect, useState, type CSSProperties } from "react"
import { PLACE } from "./config.ts"
import { berlinTime } from "./dates.ts"
import { greeting, longDate, overdueLabel, plan, todayIn, type TodayItem } from "./day.ts"
import { focusView } from "./focus.ts"
import { useFocus } from "./focusStore.ts"
import { Check, Close, ListIcon, Next, OpenRow, SkyGlyph, Target } from "./Glyphs.tsx"
import { sceneIndex } from "./pick.ts"
import { SCENES } from "./scenes.ts"
import { changes, type Task } from "./task.ts"
import { useTasks } from "./tasks.ts"
import { degrees } from "./weather.ts"
import { useWeather } from "./useWeather.ts"

/** Notion page IDs with dashes; openPage is reported to want this form. */
const dashed = (id: string) => {
  const h = id.replace(/-/g, "")
  return /^[0-9a-f]{32}$/i.test(h) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : id
}

/** Re-renders on every minute change, aligned to the wall clock. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(new Date())
      t = setTimeout(tick, 60000 - (Date.now() % 60000) + 50)
    }
    t = setTimeout(tick, 60000 - (Date.now() % 60000) + 50)
    const wake = () => document.visibilityState === "visible" && setNow(new Date())
    document.addEventListener("visibilitychange", wake)
    return () => {
      clearTimeout(t)
      document.removeEventListener("visibilitychange", wake)
    }
  }, [])
  return now
}

/** Small screens get the task column as a sheet, so the landscape and the clock keep the room. */
function useNarrow(): boolean {
  const q = "(max-width: 899px)"
  const [narrow, setNarrow] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const on = () => setNarrow(m.matches)
    m.addEventListener("change", on)
    return () => m.removeEventListener("change", on)
  }, [])
  return narrow
}

export function App() {
  const now = useNow()
  const today = todayIn(now)
  const viewer = useViewer()
  return viewer.status === "success" && viewer.type === "user" ? (
    <NamedPage user={viewer.user} now={now} today={today} />
  ) : (
    <Page name={null} now={now} today={today} />
  )
}

function NamedPage({ user, now, today }: { user: NotionUser; now: Date; today: string }) {
  const name = useUserName(user)
  return <Page name={name.status === "success" ? name.name : null} now={now} today={today} />
}

function Page({ name, now, today }: { name: string | null; now: Date; today: string }) {
  const narrow = useNarrow()
  const [sheet, setSheet] = useState(false)
  const [step, setStep] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const { tasks, save, pageOf, loading, failure, truncated } = useTasks(today)
  const { focus, choose, error: focusError } = useFocus(today)
  const weather = useWeather(PLACE)
  const day = plan(tasks, today)
  const view = focusView(focus, day.today)
  const scene = SCENES[sceneIndex(today, SCENES.length, step)]

  useEffect(() => {
    if (focusError) setNotice(`Focus not saved. ${focusError}`)
  }, [focusError])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  const toggle = useCallback(
    async (t: Task) => {
      const patch = t.status === "Done" ? changes.reopen(t) : changes.complete(t, Date.now())
      const r = await save(t, patch)
      if (!r.ok) setNotice(r.message)
    },
    [save],
  )
  const open = useCallback(async (t: Task) => {
    const r = await openPage(pageOf(t.key) ?? NotionPage.fromId(dashed(t.key)), { mode: "side_peek" })
    if (r.status === "error") setNotice(`Couldn’t open the row: ${r.error.message}`)
  }, [pageOf])

  const column = (
    <TaskColumn
      day={day}
      today={today}
      loading={loading}
      failure={failure}
      truncated={truncated}
      focusKey={view.kind === "open" || view.kind === "done" ? view.task.key : null}
      onToggle={toggle}
      onFocus={(t) => {
        choose(t)
        if (narrow) setSheet(false)
      }}
      onOpen={open}
    />
  )

  return (
    <div className="page" style={{ "--accent": scene?.accent ?? "#cfe3ee" } as CSSProperties}>
      <Backdrop sceneKey={scene?.key} large={scene?.large} small={scene?.small} fallback={scene?.fallback ?? ["#2b4a63", "#0f1d2a"]} />
      <div className="scrim" />

      <header className="top">
        <div className="date">{longDate(now)}</div>
        <WeatherBadge state={weather} />
      </header>

      <main className="hero">
        <div className="time" aria-label={`It is ${berlinTime(now)} in ${PLACE.label}`}>
          {berlinTime(now)}
        </div>
        <h1 className="greeting">{greeting(now, name)}</h1>
        <FocusLine view={view} openTasks={day.today.filter((t) => t.status !== "Done")} onChoose={choose} onToggle={toggle} />
      </main>

      <footer className="credit">
        <span>{scene?.title}</span>
        <span className="dot">·</span>
        <span>{scene?.large ? "generated image" : "gradient"}</span>
        {SCENES.length > 1 && (
          <button className="ghost next" onClick={() => setStep((s) => s + 1)} aria-label="Next landscape">
            <Next />
          </button>
        )}
      </footer>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {narrow ? (
        <>
          <button className="pill" onClick={() => setSheet(true)} aria-expanded={sheet}>
            <ListIcon /> Today · {day.open} open
          </button>
          {sheet && (
            <div className="sheet" role="dialog" aria-label="Tasks">
              <button className="ghost sheet-close" onClick={() => setSheet(false)} aria-label="Close">
                <Close />
              </button>
              {column}
            </div>
          )}
        </>
      ) : (
        <aside className="column">{column}</aside>
      )}
    </div>
  )
}

function Backdrop({ sceneKey, large, small, fallback }: { sceneKey?: string; large?: string; small?: string; fallback: [string, string] }) {
  const [loaded, setLoaded] = useState<string | null>(null)
  return (
    <div className="backdrop" style={{ background: `linear-gradient(180deg, ${fallback[0]}, ${fallback[1]})` }}>
      {large && (
        <img
          key={sceneKey}
          className={loaded === sceneKey ? "photo shown" : "photo"}
          src={large}
          srcSet={small ? `${small} 1280w, ${large} 2560w` : undefined}
          sizes="100vw"
          alt=""
          onLoad={() => setLoaded(sceneKey ?? null)}
        />
      )}
    </div>
  )
}

function WeatherBadge({ state }: { state: ReturnType<typeof useWeather> }) {
  if (state.kind === "loading")
    return (
      <div className="weather muted" aria-live="polite">
        <span className="weather-place">{PLACE.label}</span>
      </div>
    )
  if (state.kind === "off")
    return (
      <div className="weather muted" title={state.reason === "offline" ? "You are offline" : "Weather needs network access for api.open-meteo.com"}>
        <span className="weather-place">{PLACE.label}</span>
        <span className="weather-off">Weather off</span>
      </div>
    )
  const w = state.weather
  return (
    <div className="weather" title={state.kind === "cached" ? "Last known weather" : "Open-Meteo"}>
      <SkyGlyph sky={w.sky} isDay={w.isDay} />
      <div>
        <div className="weather-temp">{degrees(w.temperature)}</div>
        <div className="weather-place">
          {PLACE.label}
          {state.kind === "cached" ? ` · as of ${berlinTime(new Date(w.at))}` : ""}
        </div>
      </div>
      {w.high !== null && w.low !== null && (
        <div className="weather-range">
          <div>{w.label}</div>
          <div>
            {degrees(w.high)} / {degrees(w.low)}
          </div>
        </div>
      )}
    </div>
  )
}

function FocusLine({ view, openTasks, onChoose, onToggle }: { view: ReturnType<typeof focusView>; openTasks: Task[]; onChoose: (t: Task) => void; onToggle: (t: Task) => void }) {
  const [changing, setChanging] = useState(false)
  useEffect(() => setChanging(false), [view.kind === "open" ? view.task.key : view.kind])
  const chips = (list: Task[], lead: string) =>
    list.length > 0 && (
      <div className="chips">
        <span className="chips-lead">{lead}</span>
        {list.map((t) => (
          <button key={t.key} className="chip" onClick={() => onChoose(t)}>
            {t.title}
          </button>
        ))}
      </div>
    )

  return (
    <section className="focus" aria-label="Today's focus">
      <div className="focus-label">
        Today’s focus
        {view.kind === "open" && (
          <button className="link" onClick={() => setChanging((c) => !c)}>
            {changing ? "Keep it" : "Change"}
          </button>
        )}
      </div>
      {view.kind === "none" && (
        <>
          <div className="focus-title quiet">What matters most today?</div>
          {chips(view.suggestions, "Pick one")}
        </>
      )}
      {view.kind === "open" && (
        <>
          <div className="focus-title">
            <button className="check" onClick={() => onToggle(view.task)} aria-label={`Mark “${view.task.title}” done`}>
              <Check done={false} />
            </button>
            <span>{view.task.title}</span>
          </div>
          {changing && chips(openTasks.filter((t) => t.key !== view.task.key).slice(0, 4), "Instead")}
        </>
      )}
      {view.kind === "done" && (
        <>
          <div className="focus-title done">
            <button className="check" onClick={() => onToggle(view.task)} aria-label={`Reopen “${view.task.title}”`}>
              <Check done />
            </button>
            <span>{view.task.title}</span>
          </div>
          {chips(view.next, "Done. Next:")}
        </>
      )}
      {view.kind === "gone" && <div className="focus-title quiet">{view.title}</div>}
    </section>
  )
}

type ColumnProps = {
  day: ReturnType<typeof plan>
  today: string
  loading: boolean
  failure: string | null
  truncated: boolean
  focusKey: string | null
  onToggle: (t: Task) => void
  onFocus: (t: Task) => void
  onOpen: (t: Task) => void
}

function TaskColumn({ day, today, loading, failure, truncated, focusKey, onToggle, onFocus, onOpen }: ColumnProps) {
  return (
    <div className="tasks">
      <h2 className="tasks-head">
        Today <span className="count">{loading ? "…" : `${day.open} open`}</span>
      </h2>
      {failure && <p className="state">{failure}</p>}
      {!failure && !loading && day.today.length === 0 && <p className="state">Nothing planned for today. Enjoy the view.</p>}
      <ul className="list">
        {day.today.map((t) => (
          <Row key={t.key} t={t} today={today} focused={focusKey === t.key} onToggle={onToggle} onFocus={onFocus} onOpen={onOpen} />
        ))}
      </ul>

      {day.week.length > 0 && (
        <>
          <h2 className="tasks-head week">
            This week <span className="count">{day.weekCount}</span>
          </h2>
          {day.week.map((g) => (
            <div key={g.day} className="group">
              <div className="group-day">{g.label}</div>
              <ul className="list">
                {g.tasks.map((t) => (
                  <Row key={t.key} t={{ ...t, overdueSince: null }} today={today} focused={false} onToggle={onToggle} onOpen={onOpen} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {truncated && <p className="state">Showing the first 100 tasks.</p>}
    </div>
  )
}

function Row({ t, today, focused, onToggle, onFocus, onOpen }: { t: TodayItem; today: string; focused: boolean; onToggle: (t: Task) => void; onFocus?: (t: Task) => void; onOpen: (t: Task) => void }) {
  const done = t.status === "Done"
  const meta = done ? `Done ${t.completed?.time ?? ""}`.trim() : t.overdueSince ? overdueLabel(t.overdueSince, today) : t.area
  return (
    <li className={`row${done ? " done" : ""}${focused ? " focused" : ""}${t.overdueSince && !done ? " overdue" : ""}`}>
      <button className="check" onClick={() => onToggle(t)} aria-label={done ? `Reopen “${t.title}”` : `Mark “${t.title}” done`}>
        <Check done={done} />
      </button>
      <div className="row-text">
        <div className="row-title">{t.title}</div>
        {meta && <div className="row-meta">{meta}</div>}
      </div>
      <div className="row-actions">
        {onFocus && !done && (
          <button className="ghost" onClick={() => onFocus(t)} aria-label={`Make “${t.title}” today’s focus`} title="Make this today’s focus">
            <Target />
          </button>
        )}
        <button className="ghost" onClick={() => onOpen(t)} aria-label={`Open “${t.title}”`} title="Open the row">
          <OpenRow />
        </button>
      </div>
    </li>
  )
}
