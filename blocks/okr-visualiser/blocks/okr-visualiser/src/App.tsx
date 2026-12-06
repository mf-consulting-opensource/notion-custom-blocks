import { useTheme } from "@notionhq/custom-blocks/react"
import { useEffect, useMemo, useState } from "react"
import { usePlan, type KeyResult, type Objective } from "./data"
import { Detail, type Edit } from "./Detail"
import { num, pct, plural, points, tenth, whole, withUnit } from "./format"
import { actualAt, zonedNow, parseNumber, quarterElapsed, rollup, rollupObjectives, stepFor, type Rollup } from "./rollup"
import { Count, Tank, type Column } from "./Tank"

type Place = { objective: string | null; kr: string | null }
const NONE: Edit = { actual: null, target: null }
const KEY = "okr-visualiser-place"

// Notion can unmount the block while a row is open; come back to the same spot within a few minutes.
function restore(): Place {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as (Place & { at: number }) | null
    if (saved && Date.now() - saved.at < 180_000) return { objective: saved.objective, kr: saved.kr }
  } catch { /* storage can be blocked in the sandbox */ }
  return { objective: null, kr: null }
}

type Group = { objective: Objective; krs: KeyResult[]; saved: Rollup; live: Rollup }

export function App() {
  const theme = useTheme()
  const plan = usePlan()
  const [place, setPlace] = useState<Place>(restore)
  const [edit, setEdit] = useState<Edit>(NONE)
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ ...place, at: Date.now() })) } catch { /* see restore */ }
  }, [place])
  const go = (next: Place) => { setPlace(next); setEdit(NONE) }

  const view = useMemo(() => {
    if (plan.status !== "ready") return null
    const quarter = plan.objectives.map(o => o.quarter).sort((a, b) => b.slice(3).localeCompare(a.slice(3)) || b.localeCompare(a))[0] ?? ""
    const groups: Group[] = plan.objectives.filter(o => o.quarter === quarter).map(objective => {
      const krs = plan.keyResults.filter(k => k.objectiveId === objective.id)
      const edited = krs.map(k => k.id !== place.kr ? k : {
        ...k,
        actual: edit.actual === null ? k.actual : (parseNumber(edit.actual) ?? k.actual),
        target: edit.target === null ? k.target : (parseNumber(edit.target) ?? k.target),
      })
      return { objective, krs, saved: rollup(krs), live: rollup(edited) }
    })
    const known = new Set(plan.objectives.map(o => o.id))
    return {
      quarter, groups,
      strays: plan.keyResults.filter(k => !k.objectiveId || !known.has(k.objectiveId)),
      count: groups.reduce((n, g) => n + g.krs.length, 0),
      total: rollupObjectives(groups.map(g => ({ weight: g.objective.weight, progress: g.live.progress }))),
    }
  }, [plan, place.kr, edit])

  const shell = (children: React.ReactNode) => <main className="okr" data-theme={theme}>{children}</main>
  if (plan.status === "error") return shell(<p className="problem pad" role="alert">The objectives could not be read from Notion. {plan.message}</p>)
  if (!view || plan.status !== "ready") return shell(<p className="quiet pad">Reading objectives…</p>)

  const notices = (
    <>
      {!plan.complete && <p className="problem">There are more rows than Notion returns in one go (999), so these totals are incomplete.</p>}
      {plan.refreshError && <p className="problem">Showing the last rows read. The latest refresh failed: {plan.refreshError}</p>}
    </>
  )
  const group = view.groups.find(g => g.objective.id === place.objective)
  if (!group) {
    const elapsed = quarterElapsed(view.quarter, zonedNow().date)
    return shell(
      <>
        <header className="top">
          <div>
            <h1>{view.quarter ? `${view.quarter} objectives` : "Objectives"}</h1>
            <p className="quiet">
              {plural(view.groups.length, "objective")}, {plural(view.count, "key result")}.
              {elapsed !== null && ` ${elapsed}% of the quarter has passed.`}
            </p>
          </div>
          <div className="total"><strong><Count value={view.total} /></strong><span>done overall</span></div>
        </header>
        {notices}
        {!view.groups.length && <p className="quiet pad">No objectives yet. Add a row to the Objectives database and it shows up here.</p>}
        <ul className="objectives">
          {view.groups.map(g => (
            <li key={g.objective.id}>
              <button className="objective" onClick={() => go({ objective: g.objective.id, kr: null })}>
                <span className="objective-text">
                  <span className="name">{g.objective.name}</span>
                  <span className="quiet">{g.objective.owner}{g.krs.length ? `, ${plural(g.krs.length, "key result")}` : ", no key results yet"}</span>
                </span>
                <Tank columns={columnsOf(g)} level={g.live.progress} savedLevel={g.saved.progress} height={76} />
              </button>
            </li>
          ))}
        </ul>
        <p className="legend">A wider column carries more weight. The water shows how far it is. The line is the objective’s progress.</p>
        {view.strays.length > 0 && <p className="problem">{plural(view.strays.length, "key result")} without an objective, not counted: {view.strays.map(k => k.name).join(", ")}.</p>}
      </>,
    )
  }

  const kr = group.krs.find(k => k.id === place.kr)
  const index = kr ? group.krs.indexOf(kr) : -1
  const edited = kr && { ...kr, actual: edit.actual === null ? kr.actual : parseNumber(edit.actual), target: edit.target === null ? kr.target : (parseNumber(edit.target) ?? kr.target) }
  const drag = (level: number) => {
    const value = edited && actualAt(level, edited)
    if (value !== null && value !== undefined) setEdit({ ...edit, actual: num(value) })
  }
  const step = (direction: 1 | -1) => {
    if (!edited || edited.start === null || edited.target === null) return
    const by = stepFor(edited) * direction * (edited.target < edited.start ? -1 : 1)
    setEdit({ ...edit, actual: num(Number(((edited.actual ?? edited.start) + by).toFixed(3))) })
  }
  return shell(
    <>
      <nav className="crumbs">
        <button className="plain" onClick={() => go({ objective: null, kr: null })}>← All objectives, <Count value={view.total} /></button>
        {kr && <button className="plain" onClick={() => go({ objective: group.objective.id, kr: null })}>How this adds up</button>}
      </nav>
      {notices}
      <header className="objective-head">
        <h1>{group.objective.name}</h1>
        {!kr && <p className="quiet">{group.objective.owner}</p>}
      </header>
      {group.krs.length > 0 && (
        <Tank
          key={group.objective.id} columns={columnsOf(group)} level={group.live.progress} savedLevel={group.saved.progress} height={kr ? 180 : 230} numbered
          selected={kr?.id} onSelect={id => go({ objective: group.objective.id, kr: id })}
          onDrag={kr && !locked ? drag : undefined} onStep={step} valueText={edited ? withUnit(edited.actual, edited.unit) : undefined}
        />
      )}
      {kr
        ? <Detail key={kr.id} kr={kr} edit={edit} setEdit={setEdit} share={group.live.shares[index]} objectiveProgress={group.live.progress} sum={group.live.sum} onLock={setLocked} />
        : <Ledger group={group} onSelect={id => go({ objective: group.objective.id, kr: id })} />}
    </>,
  )
}

const columnsOf = (g: Group): Column[] => g.krs.map((k, i) => ({
  id: k.id, label: k.name, share: g.saved.shares[i].share, saved: g.saved.shares[i].progress, level: g.live.shares[i].progress,
}))

function Ledger({ group, onSelect }: { group: Group; onSelect: (id: string) => void }) {
  const { krs, live } = group
  if (!krs.length) return <p className="quiet pad">This objective has no key results yet. Relate one to it in Notion and it shows up here.</p>
  if (live.progress === null) return <p className="problem">None of these key results has a weight, so there is nothing to add up.</p>
  const open = live.shares.reduce((sum, s) => sum + s.open, 0)
  const gap = live.shares.reduce((best, s, i) => (s.open > live.shares[best].open ? i : best), 0)
  return (
    <section className="ledger" aria-label="How this objective adds up">
      <p className="why">
        {open < 0.05 ? "Every key result has reached its target."
          : <>{tenth(100 - live.progress)} points are still open. The biggest share, {tenth(live.shares[gap].open)}, is in <b>{krs[gap].name}</b>.</>}
      </p>
      <div className="row head" aria-hidden="true"><span /><span>Key result</span><span>Weight × progress</span><span>Points</span></div>
      <ol>
        {krs.map((k, i) => {
          const s = live.shares[i]
          return (
            <li key={k.id}>
              <button className="row" onClick={() => onSelect(k.id)}>
                <span className="n">{i + 1}</span>
                <span className="what"><span>{k.name}</span><small>From {num(k.start)} to {withUnit(k.target, k.unit)}, now {num(k.actual)}</small></span>
                <span className="term">{num(Number(s.share.toFixed(1)))}% × {whole(s.progress)}</span>
                <span className="points">{points(s.points)}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="row sum"><span /><span>Objective progress</span><span className="term">{points(live.sum)}, rounded</span><span className="points">{pct(live.progress)}</span></div>
      {Math.abs(live.totalWeight - 100) > 0.01 && <p className="quiet">The weights add up to {num(live.totalWeight)}, so each one counts as its share of that.</p>}
    </section>
  )
}
