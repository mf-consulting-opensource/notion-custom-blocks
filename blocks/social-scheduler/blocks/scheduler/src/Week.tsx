// WEEK: feed-style days, the selected week and the next. Empty 09:45 slots are
// clickable to write into; a post that didn't go out shows inline with its plain
// reason and Retry / Reschedule. Scheduled posts can be dragged onto an open slot,
// a day or another post (swap); the moves stay local until "Apply moves".
import { useEffect, useRef, useState, type DragEvent } from "react"
import { FeedCard, hook, num, plainError } from "./cards.tsx"
import type { Post, Signal } from "./data.ts"
import { Icon } from "./icons.tsx"
import { canDrag, inFlight, MAX_MOVES, planDrop, planned, stillValid, type Applied, type Moves, type Target } from "./moves.ts"
import { atDay, dayInfo, dayLabel, hm, slotsOf, TZ, type DayInfo } from "./time.ts"

type Props = {
  now: Date
  posts: Post[]
  drafts: Post[]
  signals: Map<string, Signal>
  onOpen: (key: string) => void
  onFill: (at: string) => void
  onRetry: (p: Post) => void
  onReschedule: (p: Post) => void
  /** Writes one reschedule request per move; resolves with the moves that failed to write and those skipped because the row changed. */
  onApplyMoves: (moves: Moves) => Promise<{ failed: Moves; skipped: Moves }>
  onNote: (msg: string) => void
}

const dkey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso))
const ymd = (di: DayInfo) => `${di.year}-${String(di.month).padStart(2, "0")}-${String(di.day).padStart(2, "0")}`
const short = (di: DayInfo) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(di.year, di.month - 1, di.day)))

function FailActs({ p, onRetry, onReschedule, onOpen }: { p: Post; onRetry: () => void; onReschedule: () => void; onOpen?: () => void }) {
  return (
    <div className="acts">
      <button className="btn sm line" onClick={(e) => { e.stopPropagation(); onRetry() }}><Icon name="retry" /> Retry now</button>
      <button className="btn sm line" onClick={(e) => { e.stopPropagation(); onReschedule() }}><Icon name="cal" /> Reschedule</button>
      {onOpen && <button className="btn sm" onClick={(e) => { e.stopPropagation(); onOpen() }}><Icon name="edit" /> Fix in editor</button>}
      {p.pendingAction === "retry" && <span className="faint" style={{ fontSize: 12 }}><span className="spin" /> Retrying…</span>}
    </div>
  )
}

export function Week({ now, posts, drafts, signals, onOpen, onFill, onRetry, onReschedule, onApplyMoves, onNote }: Props) {
  const [offset, setOffset] = useState(0)
  const [moves, setMoves] = useState<Moves>([])
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState<Applied[]>([])
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const movesRef = useRef(moves)
  movesRef.current = moves
  const applyingRef = useRef(applying)
  applyingRef.current = applying
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.matches?.("input, textarea") || e.metaKey || e.ctrlKey || document.querySelector(".layer")) return
      if (e.key === "ArrowLeft") setOffset((o) => o - 1)
      else if (e.key === "ArrowRight") setOffset((o) => o + 1)
      else if (e.key === "t" || e.key === "T") setOffset(0)
      else if (e.key === "Escape" && movesRef.current.length && !applyingRef.current) setMoves([])
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  // Applied moves stay drawn at their targets until the rows show them (or the hold runs out).
  useEffect(() => {
    if (!applied.length) return
    const { holding, done } = inFlight(applied, posts, now)
    if (!done.length) return
    setApplied(holding)
    for (const d of done) if (d.error) onNote(d.error)
  }, [posts, now, applied])
  const heldMoves = applied.map((a) => a.move)
  const held = new Set(heldMoves.map((m) => m.key))

  const today = dayInfo(0, now)
  const start = -((today.dow + 6) % 7) + 7 * offset
  const days = Array.from({ length: 14 }, (_, k) => dayInfo(start + k, now))
  const placed = planned(posts, [...heldMoves.filter((m) => !moves.some((x) => x.key === m.key)), ...moves])
  const taken = placed.filter((p) => (p.status === "scheduled" || p.status === "sending") && p.at).map((p) => Date.parse(p.at!))
  let nSched = 0
  let nOpen = 0
  let nPub = 0
  const failed = posts.filter((p) => p.status === "failed")

  /* ---------- drag and drop ---------- */
  const tryDrop = (target: Target) => (drag ? planDrop(moves, posts, drag, target, now, heldMoves) : { refused: "" })
  const accepts = (target: Target) => {
    const r = tryDrop(target)
    return !("refused" in r) && r !== moves
  }
  const zone = (id: string, target: Target) => ({
    onDragOver: (e: DragEvent) => {
      if (!drag || !accepts(target)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = "move"
      if (over !== id) setOver(id)
    },
    onDragLeave: (e: DragEvent) => {
      if (over === id && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOver(null)
    },
    onDrop: (e: DragEvent) => {
      // Same choice as dragover: a target that refuses lets the drop reach the day around it.
      if (!drag || !accepts(target)) return
      e.preventDefault()
      e.stopPropagation()
      const r = tryDrop(target)
      setDrag(null)
      setOver(null)
      if ("refused" in r) {
        if (r.refused) onNote(r.refused)
      } else setMoves(r)
    },
  })
  const dragProps = (p: Post) =>
    !applying && !held.has(p.key) && canDrag(p, now)
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData("text/plain", p.key)
            e.dataTransfer.effectAllowed = "move"
            setDrag(p.key)
          },
          onDragEnd: () => {
            setDrag(null)
            setOver(null)
          },
        }
      : {}

  const apply = async () => {
    const { apply: valid, dropped } = stillValid(moves, posts, new Date())
    for (const d of dropped) onNote(`Skipped a move: ${d.why.toLowerCase()}`)
    if (!valid.length) return setMoves([])
    setApplying(true)
    try {
      const { failed: failedMoves, skipped } = await onApplyMoves(valid)
      const at = Date.now()
      const sent = valid.filter((m) => !failedMoves.includes(m) && !skipped.includes(m))
      setApplied((prev) => [...prev, ...sent.map((move) => ({ move, at }))])
      setMoves(failedMoves)
      if (failedMoves.length) onNote(`${failedMoves.length} move${failedMoves.length > 1 ? "s" : ""} didn't save — try again`)
      else if (sent.length) onNote(`Moving ${sent.length} post${sent.length > 1 ? "s" : ""} in the queue…`)
    } finally {
      setApplying(false)
    }
  }

  // Slots freed only by a planned or applied move: still occupied in the queue until the move lands.
  const freed = new Set([...moves, ...heldMoves].map((m) => Date.parse(m.from)))
  const dayBlock = (di: DayInfo) => {
    const key = ymd(di)
    const items: Array<{ t: number; p?: (typeof placed)[number]; slot?: string }> = []
    for (const p of placed) {
      if (p.at && dkey(p.at) === key) {
        items.push({ t: Date.parse(p.at), p })
        if (p.status === "scheduled") nSched++
        if (p.status === "published") nPub++
      }
    }
    for (const t of slotsOf(di.dow)) {
      const at = atDay(di, t)
      if (Date.parse(at) > +now && !taken.includes(Date.parse(at))) {
        items.push({ t: Date.parse(at), slot: at })
        nOpen++
      }
    }
    items.sort((a, b) => a.t - b.t)
    const label = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" }).format(new Date(Date.UTC(di.year, di.month - 1, di.day)))
    const weekend = di.dow === 0 || di.dow === 6
    const count = items.filter((x) => x.p).length
    const dayId = `day:${key}`
    return (
      <div className={`wk-day ${di.i < 0 ? "past" : ""} ${over === dayId ? "drop-ok" : ""}`} key={key} {...zone(dayId, { kind: "day", day: di })}>
        <div className="wk-dh"><b>{label}</b>{di.i === 0 && <span className="today">Today</span>}<span className="ct">{count ? `${count} post${count > 1 ? "s" : ""}` : ""}</span></div>
        {items.length ? (
          items.map((x) =>
            x.slot ? (
              <div className="wk-it" key={x.slot}><div className="tm">{hm(x.slot)}</div>
                <button
                  className={`slot ${over === `slot:${x.slot}` ? "drop-ok" : ""}`}
                  onClick={() => (freed.has(Date.parse(x.slot!)) ? onNote("This slot frees up once the move is applied and lands") : onFill(x.slot!))}
                  {...zone(`slot:${x.slot}`, { kind: "slot", at: x.slot })}
                >
                  <Icon name="plus" /> {drag ? "Drop here" : freed.has(Date.parse(x.slot)) ? "Freed by a move" : "Open slot"}<span className="sp" />{drag ? hm(x.slot) : freed.has(Date.parse(x.slot)) ? "" : "Write into it"}
                </button>
              </div>
            ) : (
              <div
                className={`wk-it wk-card ${x.p!.key === drag ? "dragging" : ""} ${x.p!.movedFrom ? "moved" : ""} ${over === `post:${x.p!.key}` ? "drop-ok" : ""} ${canDrag(x.p!, now) && !applying && !held.has(x.p!.key) ? "movable" : ""}`}
                key={x.p!.key}
                data-post={x.p!.key}
                {...dragProps(x.p!)}
                {...zone(`post:${x.p!.key}`, { kind: "post", key: x.p!.key })}
              >
                <div className="tm">{hm(new Date(x.t))}</div>
                <div>
                  {x.p!.movedFrom && (
                    <div className="moved-from">
                      {moves.some((m) => m.key === x.p!.key) ? <Icon name="cal" /> : <span className="spin" />} Moving from {dayLabel(x.p!.movedFrom)}, {hm(x.p!.movedFrom)}
                    </div>
                  )}
                  <FeedCard
                    p={x.p!.movedFrom ? { ...x.p!, scheduledFor: x.p!.at } : x.p!}
                    now={now}
                    signal={x.p!.signalIds[0] ? (signals.get(x.p!.signalIds[0]) ?? null) : null}
                    onOpen={() => onOpen(x.p!.key)}
                    failBox={x.p!.status === "failed" ? (
                      <div className="fail-box" style={{ marginTop: 12 }}>
                        <b>{plainError(x.p!.error)}</b>
                        <FailActs p={x.p!} onRetry={() => onRetry(x.p!)} onReschedule={() => onReschedule(x.p!)} />
                      </div>
                    ) : undefined}
                  />
                </div>
              </div>
            ),
          )
        ) : (
          <div className="nothing">{drag && di.i >= 0 ? "Drop here to keep the post's time of day." : weekend ? (di.i < 0 ? "Weekend." : "Weekend · no queue slot. Pick time to post one-off.") : di.i < 0 ? "Nothing went out." : "Nothing planned."}</div>
        )}
      </div>
    )
  }
  const second = days[7]!
  const blocks = [
    ...days.slice(0, 7).map(dayBlock),
    <div className="wk-divider" key="divider"><span>{offset === 0 ? "Next week" : "Following week"} · {short(second)} – {short(days[13]!)}</span></div>,
    ...days.slice(7).map(dayBlock),
  ]

  const a = days[0]!
  const b = days[13]!
  const mon = (d: typeof a) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)))
  return (
    <div className="week">
      <section className="wk-main">
        <div className="wk-head">
          <h2>{offset === 0 ? "This week & next" : offset === -1 ? "Last week & this" : offset === 1 ? "Next week & after" : "Two weeks"}</h2>
          <span className="muted">{a.day} {mon(a)} – {b.day} {mon(b)}</span>
          <span className="sp" />
          <button className="ib" onClick={() => setOffset(offset - 1)} title="Previous (←)"><Icon name="left" /></button>
          <button className="btn sm line" onClick={() => setOffset(0)}>Today <kbd>T</kbd></button>
          <button className="ib" onClick={() => setOffset(offset + 1)} title="Next (→)"><Icon name="right" /></button>
        </div>
        <div className="wk-sum">
          {nSched > 0 && <span className="pill sched">{nSched} scheduled</span>}
          {nOpen > 0 && <span className="pill">{nOpen} open slot{nOpen > 1 ? "s" : ""}</span>}
          {nPub > 0 && <span className="pill pub">{nPub} published</span>}
          {failed.length > 0 && <span className="pill fail">{failed.length} needs you</span>}
        </div>
        {blocks}
        {moves.length > 0 && (
          <div className="wk-apply">
            <span><b>{moves.length} move{moves.length > 1 ? "s" : ""}</b>{moves.length >= MAX_MOVES ? " · the most at once" : " · nothing changes in the queue until you apply"}</span>
            <span className="sp" />
            <button className="btn sm line" disabled={applying} onClick={() => setMoves([])}>Cancel <kbd>Esc</kbd></button>
            <button className="btn sm" disabled={applying} onClick={() => void apply()}>{applying ? <><span className="spin" /> Applying…</> : "Apply moves"}</button>
          </div>
        )}
      </section>
      <aside className="side">
        <h4>Needs you</h4>
        {failed.length ? (
          failed.map((p) => (
            <div className="att" key={p.key}>
              <div className="hd"><Icon name="warn" /> Didn't go out{p.scheduledFor ? ` · ${dayLabel(p.scheduledFor)}, ${hm(p.scheduledFor)}` : ""}</div>
              <div className="tx">{hook(p.text)}</div>
              <div className="why">{plainError(p.error)}</div>
              <FailActs p={p} onRetry={() => onRetry(p)} onReschedule={() => onReschedule(p)} onOpen={() => onOpen(p.key)} />
            </div>
          ))
        ) : (
          <div className="calm">Nothing</div>
        )}
        <h4 style={{ marginTop: 18 }}>Drafts</h4>
        {drafts.filter((p) => p.text.trim()).length ? (
          drafts.filter((p) => p.text.trim()).map((p) => (
            <button className="ri" key={p.key} onClick={() => onOpen(p.key)}><div className="t">{hook(p.text)}</div><div className="m">{num(p.text.length)} chars</div></button>
          ))
        ) : (
          <div className="calm">None</div>
        )}
      </aside>
    </div>
  )
}
