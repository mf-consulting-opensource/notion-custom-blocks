// INBOX: signals to write from (newest first; Used/Archived behind "Show used"),
// quick capture, and the source panel shared with Write. The Cuts tab lists
// video cuts at Ready to Post (rule: lib/cut-list.ts).
import { AUTHOR } from "./author.ts"
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import { pageId } from "./pageId.ts"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { cutList } from "./lib/cut-list.ts"
import { hook } from "./cards.tsx"
import { CutPanel, CutRow } from "./Cuts.tsx"
import type { Cut, Post, Signal } from "./data.ts"
import { Icon } from "./icons.tsx"
import { relShort, whenShort } from "./time.ts"

const done = (s: Signal) => s.status === "Used" || s.status === "Archived"
const at = (s: Signal) => s.capturedDate ?? s.created ?? "1970-01-01"
const mine = (s: Signal) => s.capturedBy.includes(AUTHOR.first)
const initial = (s: Signal) => {
  const n = s.capturedBy[0] ?? "?"
  return n === "Agent" ? "A" : n[0]!
}
const host = (u: string) => {
  try {
    const x = new URL(u)
    return x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, "")
  } catch {
    return u
  }
}

function Who({ s }: { s: Signal }) {
  return <span className={`who ${mine(s) ? "me" : ""}`} title={`Captured by ${s.capturedBy.join(", ") || "unknown"}`}>{initial(s)}</span>
}

function postState(p: Post, now: Date): [string, string] {
  if (p.status === "published") return ["Published", "pub"]
  if (p.status === "failed") return ["Didn't go out", "fail"]
  if (p.status === "scheduled" && p.scheduledFor) return [relShort(p.scheduledFor, now), ""]
  if (p.status === "sending") return ["Sending", ""]
  return ["Draft", ""]
}

function Body({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const [fits, setFits] = useState(true)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = ref.current
    if (b && !open) setFits(b.scrollHeight <= b.clientHeight + 2)
  }, [text, open])
  if (!text) return null
  return (
    <>
      <div ref={ref} className={`body ${open ? "open" : "clamp"}`}>{text}</div>
      {!fits && <button className="unfurl" onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button>}
    </>
  )
}

export function SourcePanel(props: {
  signal: Signal
  posts: Post[]
  here?: string
  now: Date
  onOpen: (key: string) => void
  onHide?: () => void
  actions?: React.ReactNode
}) {
  const { signal: s, posts, here, now } = props
  return (
    <>
      {props.onHide && (
        <div className="sp-top"><Icon name="signal" /> Signal<span className="sp" /><button className="ib" onClick={props.onHide} title="Hide (S)"><Icon name="x" /></button></div>
      )}
      <h3>{s.title}</h3>
      <div className="meta">
        <Who s={s} />
        <span>{s.capturedBy.join(", ") || "Unknown"}</span>·<span>{whenShort(at(s), now)}</span>
        {s.sourceType && <>·<span>{s.sourceType}</span></>}
      </div>
      <Body text={s.notes} />
      {s.sourceUrl && (
        <a className="src" href={s.sourceUrl} title={s.sourceUrl} onClick={(e) => { e.preventDefault(); void openExternalUrl(s.sourceUrl!) }}>
          <Icon name="ext" /><span>{host(s.sourceUrl)}</span>
        </a>
      )}
      <button className="src" onClick={() => void openPage(pageId(s.key), { mode: "side_peek" })}><Icon name="page" /><span>Open the signal</span></button>
      <div className="sp-sec">Posts from this signal</div>
      {posts.length ? (
        posts.map((p) => {
          const [m, cls] = postState(p, now)
          return (
            <button key={p.key} className={`lp ${p.key === here ? "here" : ""}`} onClick={() => props.onOpen(p.key)}>
              <span className="t">{hook(p.text) || "New post"}</span>
              <span className={`m ${cls}`}>{p.key === here && p.status === "draft" ? "Writing" : m}</span>
            </button>
          )
        })
      ) : (
        <div className="calm" style={{ padding: "2px 0" }}>{here === "new" ? "This is the first" : "None yet"}</div>
      )}
      {props.actions && <div className="sp-acts">{props.actions}</div>}
    </>
  )
}

type InboxProps = {
  now: Date
  signals: Signal[]
  postsOf: (key: string) => Post[]
  onCapture: (title: string, thenWrite: boolean) => Promise<string | null>
  onWrite: (signalKey: string) => void
  onArchive: (s: Signal) => void
  onOpen: (key: string) => void
  /** Every Cuts row (any status: staleness compares them all). */
  cuts: Cut[]
  /** Cuts couldn't load (e.g. the block isn't bound to it yet). */
  cutsError?: string | null
  /** Cuts has more rows than one query returns: the list may be partial. */
  cutsTruncated?: boolean
  /** Cut keys a loaded post already relates to (covers a row created a moment ago). */
  usedCuts: Set<string>
  postsOfCut: (key: string) => Post[]
  onWriteCut: (cutKey: string) => void
}

export type InboxTab = "signals" | "cuts"

export function Inbox({ now, signals, postsOf, onCapture, onWrite, onArchive, onOpen, cuts, cutsError, cutsTruncated, usedCuts, postsOfCut, onWriteCut }: InboxProps) {
  const [tab, setTab] = useState<InboxTab>("signals")
  const [showDone, setShowDone] = useState(false)
  const [showUsedCuts, setShowUsedCuts] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [cutSel, setCutSel] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const sorted = [...signals].sort((a, b) => at(b).localeCompare(at(a)))
  const items = sorted.filter((s) => showDone || !done(s))
  const hidden = sorted.filter(done).length
  const current = items.find((s) => s.key === sel) ?? items[0] ?? null
  const cutView = cutList(cuts, { usedKeys: usedCuts, showUsed: showUsedCuts })
  const freshCuts = cutView.items.filter((c) => !c.used).length
  const cut = cutView.items.find((c) => c.key === cutSel) ?? cutView.items[0] ?? null

  const move = (d: number) => {
    const keys = tab === "cuts" ? cutView.items.map((c) => c.key) : items.map((s) => s.key)
    if (!keys.length) return
    const i = keys.indexOf((tab === "cuts" ? cut?.key : current?.key) ?? "")
    const next = keys[Math.max(0, Math.min(keys.length - 1, (i < 0 ? 0 : i) + d))]!
    if (tab === "cuts") setCutSel(next)
    else setSel(next)
    document.querySelector(`.srow[data-key="${next}"]`)?.scrollIntoView({ block: "nearest" })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.matches?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey || document.querySelector(".layer")) return
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault()
        move(1)
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault()
        move(-1)
      } else if (tab === "cuts") {
        // Enter on a focused link or button (a source link, Show used, a tab) keeps its own meaning.
        if (e.key === "Enter" && t.closest?.("a, button:not(.srow)")) return
        if ((e.key === "Enter" || e.key === "ArrowRight") && cut) {
          e.preventDefault()
          onWriteCut(cut.key)
        }
      } else if ((e.key === "Enter" || e.key === "ArrowRight") && current && current.status !== "Archived") {
        e.preventDefault()
        onWrite(current.key)
      } else if ((e.key === "a" || e.key === "A") && current) onArchive(current)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  return (
    <div className="sigs">
      <section className="sigs-main">
        <div className="sigs-in">
          <div className="cap-in">
            <Icon name="plus" />
            <input
              id="capture"
              placeholder="Capture a signal"
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && draft.trim()) {
                  e.preventDefault()
                  const title = draft.trim()
                  setDraft("")
                  const key = await onCapture(title, e.metaKey || e.ctrlKey)
                  if (key) setSel(key)
                }
                if (e.key === "Escape") e.currentTarget.blur()
              }}
            />
            <kbd>I</kbd>
          </div>
          <div className="ibx-h">
            <div className="seg">
              <button className={tab === "signals" ? "on" : ""} onClick={() => setTab("signals")}>Signals<span className="n">{items.length}</span></button>
              <button className={tab === "cuts" ? "on" : ""} onClick={() => setTab("cuts")}>Cuts<span className="n">{freshCuts}</span></button>
            </div>
            <span className="sp" />
            {tab === "signals" && hidden > 0 && <button className="tglink" onClick={() => setShowDone(!showDone)}>{showDone ? "Hide used" : "Show used"} · {hidden}</button>}
            {tab === "cuts" && cutView.hidden > 0 && <button className="tglink" onClick={() => setShowUsedCuts(!showUsedCuts)}>{showUsedCuts ? "Hide used" : "Show used"} · {cutView.hidden}</button>}
          </div>
          {tab === "cuts" ? (
            <div className="sg-list">
              {cutsError ? (
                <div className="empty"><b>Notion couldn't load the social cuts.</b>{cutsError}</div>
              ) : cutView.items.length ? (
                cutView.items.map((c) => (
                  <CutRow key={c.key} c={c} now={now} on={cut?.key === c.key} onSelect={(e) => (cut?.key === c.key && e.detail >= 2 ? onWriteCut(c.key) : setCutSel(c.key))} />
                ))
              ) : (
                <div className="empty"><b>No cuts ready.</b>Cuts appear here once their Status is Ready to Post.</div>
              )}
              {cutsTruncated && <div className="calm" style={{ padding: "10px 14px" }}>Cuts has more rows than the block loads at once, so this list may be missing some.</div>}
            </div>
          ) : (
          <div className="sg-list">
            {items.length ? (
              items.map((s) => {
                const n = postsOf(s.key).length
                return (
                  <button
                    key={s.key}
                    data-key={s.key}
                    className={`srow ${current?.key === s.key ? "on" : ""} ${done(s) ? "dim" : ""}`}
                    onClick={(e) => (current?.key === s.key && e.detail >= 2 && s.status !== "Archived" ? onWrite(s.key) : setSel(s.key))}
                  >
                    <span className="sic"><Who s={s} /></span>
                    <span style={{ minWidth: 0 }}>
                      <div className="st">{s.title || "Untitled signal"}</div>
                      <div className="sm">{s.sourceType ?? "Signal"} · {whenShort(at(s), now)}</div>
                    </span>
                    <span className="sr">{done(s) ? <span className="state-tag">{s.status}</span> : n ? `${n} post${n > 1 ? "s" : ""}` : ""}<kbd>↵</kbd></span>
                  </button>
                )
              })
            ) : (
              <div className="empty"><b>Inbox zero.</b>Press I to capture one.</div>
            )}
          </div>
          )}
        </div>
      </section>
      <aside className="sigp">
        {tab === "cuts" ? (
          cut ? (
            <CutPanel
              cut={cut}
              posts={postsOfCut(cut.key)}
              now={now}
              onOpen={onOpen}
              actions={<button className="btn primary sm" onClick={() => onWriteCut(cut.key)}>Write from cut <kbd>↵</kbd></button>}
            />
          ) : (
            <div className="calm">Nothing selected.</div>
          )
        ) : current ? (
          <SourcePanel
            signal={current}
            posts={postsOf(current.key)}
            now={now}
            onOpen={onOpen}
            actions={
              current.status === "Archived" ? (
                <button className="btn sm line" onClick={() => onArchive(current)}>Restore <kbd>A</kbd></button>
              ) : (
                <>
                  <button className="btn primary sm" onClick={() => onWrite(current.key)}>Write from this <kbd>↵</kbd></button>
                  <button className="btn sm" onClick={() => onArchive(current)}>Archive <kbd>A</kbd></button>
                </>
              )
            }
          />
        ) : (
          <div className="calm">Nothing selected.</div>
        )}
      </aside>
    </div>
  )
}
