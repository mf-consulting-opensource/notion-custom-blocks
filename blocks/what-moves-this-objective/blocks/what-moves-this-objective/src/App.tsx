import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useContainingPage, usePage, useTheme } from "@notionhq/custom-blocks/react"
import { useMemo, useState, type ReactNode } from "react"
import { Count } from "./Count"
import { usePlan, type KeyResult, type Objective } from "./data"
import { pageIdOf } from "./pageId"
import { num, pct, points, signed, tenth, withUnit } from "./format"
import { hold, leaders, openTotal, pace, rank } from "./moves"
import { zonedNow, parseNumber, quarterElapsed, rollup, type Rollup } from "./rollup"
import { Fill, Row } from "./Row"

export function App() {
  const theme = useTheme()
  const at = useContainingPage()
  const shell = (children: ReactNode) => <main className="moves" data-theme={theme}>{children}</main>
  if (at.status === "loading") return shell(<p className="quiet">Reading this objective…</p>)
  if (at.status === "error") return shell(<p className="problem" role="alert">Notion did not say which page this is. {at.error.message}</p>)
  if (at.type !== "page") return shell(<p className="quiet">Open an objective to see what moves it.</p>)
  return shell(<ContainingObjective page={at.page} />)
}

/**
 * In a database page layout Notion does not yet ask the viewer to approve reading the containing page (custom blocks
 * beta, December 2026), so the read fails with grant_required. On the objective's own page Notion asks once and it works.
 */
function NotApproved() {
  return (
    <p className="problem" role="alert">
      Notion has not approved reading this page. Approve the block's "Access all pages" request (once per person), or
      add the block to the objective page itself: type /what-moves-this-objective in the page and approve it there.
    </p>
  )
}

/**
 * Reads the containing page to learn its id; the rows themselves come from the bound data sources.
 * Notion sends a new location on navigation and also when the display mode changes (peek to full page). While the
 * page is read again, keep the last objective on screen but locked, so a half-typed check-in is not lost; it unlocks
 * when the read confirms the same page and starts afresh when it is another one.
 */
function ContainingObjective({ page }: { page: NotionPage }) {
  const here = usePage(page)
  const [last, setLast] = useState<string | null>(null)
  const confirmed = here.status === "success" ? pageIdOf(here) : undefined
  if (confirmed !== undefined && confirmed !== last) setLast(confirmed)
  if (here.status === "error" && here.error.code === "grant_required") return <NotApproved />
  if (here.status === "error") return <p className="problem" role="alert">This page could not be read from Notion. {here.error.message}</p>
  const pageKey = here.status === "success" ? confirmed : last
  if (here.status === "loading" && !pageKey) return <p className="quiet">Reading this objective…</p>
  if (!pageKey) return <p className="quiet">This page is not in the Objectives database, so there is nothing to add up.</p>
  const frozen = here.status !== "success"
  // One layout instance serves every row, so nothing may survive a change of page.
  return (
    <div className="frame" inert={frozen} aria-busy={frozen}>
      <ObjectiveModule key={pageKey} pageKey={pageKey} />
    </div>
  )
}

function ObjectiveModule({ pageKey }: { pageKey: string }) {
  const plan = usePlan(pageKey)
  if (plan.status === "loading") return <p className="quiet">Reading this objective…</p>
  if (plan.status === "error") return <p className="problem" role="alert">The key results could not be read from Notion. {plan.message}</p>
  if (plan.status === "not-an-objective") return <p className="quiet">This page is not in the Objectives database, so there is nothing to add up.</p>
  if (!plan.keyResults.length) return <p className="quiet">No key results yet. Relate one to this objective and it shows up here.</p>
  return (
    <>
      {!plan.complete && <p className="problem">There are more key results than Notion returns in one go (999), so this total is incomplete.</p>}
      {plan.refreshError && <p className="problem">Showing the last rows read. The latest refresh failed: {plan.refreshError}</p>}
      <Moves objective={plan.objective} krs={plan.keyResults} />
    </>
  )
}

function Moves({ objective, krs }: { objective: Objective; krs: KeyResult[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [held, setHeld] = useState<string[] | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)

  const typed = draft === null ? null : parseNumber(draft)
  const saved = useMemo(() => rollup(krs), [krs])
  const live = useMemo(() => rollup(krs.map(k => (k.id === openId && typed !== null ? { ...k, actual: typed } : k))), [krs, openId, typed])
  if (saved.progress === null || live.progress === null) return <p className="problem">None of these key results has a weight, so there is nothing to add up.</p>

  const order = hold(rank(saved).map(i => krs[i].id), held)
  const widest = Math.max(...saved.shares.map(s => s.share))
  const elapsed = quarterElapsed(objective.quarter, zonedNow().date)
  const tried = krs.find(k => k.id === openId && typed !== null && typed !== k.actual)
  const toggle = (id: string) => {
    if (locked) return
    setDraft(null)
    setOpenId(openId === id ? null : id)
    setHeld(openId === id ? null : order)
  }
  return (
    <>
      <header className="head">
        <p className="figure">
          <strong><Count value={live.progress} /></strong>
          <span className={live.progress === saved.progress ? "quiet" : "gain"}>
            {live.progress === saved.progress ? "of this objective" : `${signed(live.progress - saved.progress, tenth)} points`}
          </span>
        </p>
        <p className="lead" aria-live="polite">
          {tried ? <>At <b>{withUnit(typed, tried.unit)}</b>, this objective goes from {pct(saved.progress)} to <b>{pct(live.progress)}</b>.</> : <Lead krs={krs} saved={saved} />}
        </p>
      </header>

      <div className="whole" role="img" aria-label={`${pct(live.progress)} done${elapsed === null ? "" : `, ${elapsed}% of the quarter has passed`}`}>
        <Fill saved={saved.progress} live={live.progress} />
        {elapsed !== null && <i className="now" style={{ left: `${elapsed}%` }} />}
      </div>
      {elapsed !== null && <p className="pace"><Pace progress={live.progress} elapsed={elapsed} /></p>}

      <div className="cols" aria-hidden="true"><span>Key results, most to win first</span><span>Won</span><span>To win</span></div>
      <ol>
        {order.map(id => {
          const i = krs.findIndex(k => k.id === id)
          return (
            <Row
              key={id} kr={krs[i]} saved={saved.shares[i]} live={live.shares[i]} width={(saved.shares[i].share / widest) * 100}
              open={id === openId} disabled={locked} onToggle={() => toggle(id)}
              draft={id === openId ? draft : null} setDraft={setDraft} onLock={setLocked}
            />
          )
        })}
      </ol>
      <p className="legend">A bar is as long as the key result’s weight. Points add up to the objective’s percentage.</p>
    </>
  )
}

function Lead({ krs, saved }: { krs: KeyResult[]; saved: Rollup }) {
  const top = leaders(saved)
  if (!top.length) return <>Every key result has reached its target. There is nothing left to win here.</>
  const open = points(openTotal(saved))
  const most = points(saved.shares[top[0]].open)
  if (top.length === 1) return <>Push <b>{krs[top[0]].name}</b>. It holds back {most} of the {open} points still to win.</>
  if (top.length === 2) return <>Push <b>{krs[top[0]].name}</b> or <b>{krs[top[1]].name}</b>. Each holds back {most} of the {open} points still to win.</>
  return <>{num(top.length)} key results hold back the most, {most} each of the {open} points still to win.</>
}

function Pace({ progress, elapsed }: { progress: number; elapsed: number }) {
  const gap = pace(progress, elapsed)
  return <>{elapsed}% of the quarter has passed. {gap === 0 ? "Right on an even pace." : <><b>{tenth(Math.abs(gap))} points {gap < 0 ? "behind" : "ahead of"}</b> an even pace.</>}</>
}
