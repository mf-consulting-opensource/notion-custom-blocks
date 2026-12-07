// Feed-card pieces shared by Write, Week and Published.
import { AUTHOR } from "./author.ts"
import { OpenRow } from "./OpenRow.tsx"
import { sentText } from "./lib/mentions.ts"
import { useState, type ReactNode } from "react"
import type { Cut, MediaItem, Post, Signal } from "./data.ts"
import { Icon } from "./icons.tsx"
import { dayIdxOf, dayLabel, hm, relShort } from "./time.ts"

export const hook = (text: string) => text.split("\n").find((l) => l.trim()) ?? ""
export const num = (n: number) => n.toLocaleString("en-GB")
export const RATIO: Record<string, number> = { "4:5": 4 / 5, "1:1": 1, "16:9": 16 / 9 }
export const nearestRatio = (r: number) => (["4:5", "1:1", "16:9"] as const).reduce((a, b) => (Math.abs(RATIO[b]! - r) < Math.abs(RATIO[a]! - r) ? b : a))

/** Plain words for a failure; the queue's own text stays visible underneath. */
export function plainError(message: string | null): string {
  const m = message ?? ""
  if (/reconnect|refresh|token|disconnected/i.test(m)) return "The queue lost its connection. Retry."
  if (/limit/i.test(m) && /scheduled/i.test(m)) return "The queue is full. Wait for one to go out."
  if (/video/i.test(m) && /(long|short|duration)/i.test(m)) return "LinkedIn turned the video down because of its length. Profiles take 3 seconds to 30 minutes."
  if (!m) return "This post didn't go out."
  return m
}

/** The card's top line. `actions` (Write only) sit at its right end; with actions a draft gets a line too. */
export function Stamp({ p, actions, note }: { p: Post; actions?: ReactNode; note?: string }) {
  const acts = actions ? <><span className="sp" /><span className="acts">{actions}</span></> : null
  if (p.status === "sending") {
    if (p.deferred) return <div className="stamp sending"><Icon name="clock" /> Large video — finishing outside Notion</div>
    const label = p.pendingAction === "unschedule" ? "Taking it out of the queue…" : p.pendingAction === "reschedule" ? "Moving it in the queue…" : p.pendingAction === "retry" ? "Retrying…" : p.pendingAction === "edit" ? "Updating in the queue…" : p.scheduleMode === "Now" ? (p.queueId ? "Simulating the post…" : "Simulating the post…") : "Sending to the queue…"
    return <div className="stamp sending"><span className="spin" /> {label}</div>
  }
  if (p.status === "scheduled" && p.scheduledFor) return <div className="stamp sched"><Icon name="clock" /> {dayLabel(p.scheduledFor)}, {hm(p.scheduledFor)} · Simulated{note && <span className="muted"> · {note}</span>}{acts}</div>
  if (p.status === "published") return <div className="stamp pub"><Icon name="check" /> Simulated · published{p.publishedAt ? ` ${dayLabel(p.publishedAt)}, ${hm(p.publishedAt)}` : ""}</div>
  if (p.status === "failed") return <div className="stamp fail"><Icon name="warn" /> Didn't go out{p.scheduledFor ? ` · ${dayLabel(p.scheduledFor)}, ${hm(p.scheduledFor)}` : ""}{acts}</div>
  if (p.status === "draft" && actions) return <div className="stamp draft"><Icon name="edit" /> Draft{acts}</div>
  return null
}

export function TimeLine({ p, now }: { p: Post; now: Date }) {
  if (p.status === "scheduled" && p.scheduledFor) return <><Icon name="globe" /> {relShort(p.scheduledFor, now)}</>
  if (p.status === "sending" && p.scheduleMode === "Now" && !p.pendingAction) return <><Icon name="globe" /> Now</>
  if (p.status === "published" && p.publishedAt) {
    const n = -dayIdxOf(p.publishedAt, now)
    return <>{n <= 0 ? "Today" : `${n}d`} · <Icon name="globe" /></>
  }
  return <><Icon name="clock" /> Draft</>
}

export function CardHeader({ time, onTime, title }: { time: ReactNode; onTime?: () => void; title?: string }) {
  return (
    <header className="fc-h">
      <div className="av">{AUTHOR.initials}</div>
      <div style={{ minWidth: 0 }}>
        <div className="fc-name">{AUTHOR.name}</div>
        <div className="fc-sub">{AUTHOR.line}</div>
        <div className="fc-time" onClick={onTime} title={title}>{time}</div>
      </div>
    </header>
  )
}

export const Acts = () => (
  <footer className="fc-acts">
    <span><Icon name="thumb" /> Like</span><span><Icon name="chat" /> Comment</span><span><Icon name="share" /> Repost</span><span><Icon name="send" /> Send</span>
  </footer>
)

export function SigLine({ signal }: { signal: Signal | null }) {
  if (!signal) return null
  return <div className="sigline"><Icon name="signal" /><span>{signal.title}</span></div>
}

/** One media preview. Keyed by file name by the caller: signed URLs change on every snapshot. */
export function MediaArt({ m, onRatio }: { m: MediaItem; onRatio?: (r: number) => void }) {
  if (m.kind === "unavailable") return <div className="doc-art"><Icon name="file" />{m.name} · Preview unavailable</div>
  if (m.kind === "video")
    return <video className="media-vid" src={m.url} muted playsInline preload="metadata" onLoadedMetadata={(e) => onRatio?.(e.currentTarget.videoWidth / e.currentTarget.videoHeight || 16 / 9)} />
  if (m.kind === "document") return <div className="doc-art"><Icon name="file" />{m.name}</div>
  return <img className="media-img" src={m.url} alt={m.name} onLoad={(e) => onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1)} />
}

export function FeedCard({ p, now, signal, onOpen, failBox }: { p: Post; now: Date; signal?: Signal | null; onOpen?: () => void; failBox?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const m = p.media[0]
  const long = p.text.split("\n").length > 3 || p.text.length > 170
  const [ratio, setRatio] = useState<number | null>(null)
  return (
    <article className={`fc ${p.status} ${onOpen ? "clickable" : ""}`} onClick={onOpen}>
      <Stamp p={p} actions={<OpenRow page={p.ref} />} />
      <SigLine signal={signal ?? null} />
      <CardHeader time={<TimeLine p={p} now={now} />} />
      <div className={`fc-text ${long && !expanded ? "clamp" : ""}`}>{sentText(p.text)}</div>
      {long && !expanded && (
        <button className="fc-more" onClick={(e) => { e.stopPropagation(); setExpanded(true) }}>…more</button>
      )}
      {m && (
        <div className="fc-media" style={{ aspectRatio: String(ratio ?? (m.kind === "document" ? 4 / 3 : 4 / 5)) }}>
          <MediaArt key={m.name} m={m} onRatio={(r) => setRatio(RATIO[nearestRatio(r)]!)} />
        </div>
      )}
      {failBox}
    </article>
  )
}

/** Seconds as m:ss. */
export const clock = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`)

/** "4:5 · 0:42 · claim", whatever is known about a social cut. */
export const cutFacts = (c: Cut) => [c.frame, clock(c.length), c.lens].filter(Boolean).join(" · ")

/** The source line for a post written from a social cut (the cut's twin of SigLine). */
export function CutLine({ cut }: { cut: Cut | null }) {
  if (!cut) return null
  return <div className="sigline"><Icon name="film" /><span>{cut.name || "Social cut"}</span>{cut.status === "Dropped" && <b className="state-tag warn">· Dropped</b>}</div>
}

/** A cut post's media is fixed: the cut's video in its frame. No preview (the block sandbox blocks outside origins). */
export function CutMedia({ cut }: { cut: Cut }) {
  const frame = cut.frame === "16:9" ? "16:9" : "4:5"
  return (
    <div className="fc-media cut-media" style={{ aspectRatio: String(RATIO[frame]) }}>
      <Icon name="film" />
      <b>{cutFacts(cut) || "Social cut"}</b>
      <span>The cut's video is this post's media. Sending is simulated, so it isn't uploaded.</span>
    </div>
  )
}

/** What the queue accepted, compact (post panel). Write's dock shows the full receipt with actions. */
export function Receipt({ p }: { p: Post }) {
  if (!p.queueId && p.status !== "sending" && p.status !== "failed") return null
  const head = p.status === "scheduled" ? "Simulated receipt" : p.status === "published" ? "Simulated: published" : p.status === "sending" ? (p.scheduleMode === "Now" && !p.pendingAction ? "Posting to LinkedIn now…" : "Sending to the queue…") : p.status === "failed" ? "The queue couldn't post it" : "Not in the queue"
  return (
    <div className="rc">
      <div className="rc-h">{p.status === "sending" ? <span className="spin" /> : <span className="ok"><Icon name={p.status === "failed" ? "warn" : "check"} /></span>}{head}</div>
      <dl>
        {p.status === "published"
          ? p.publishedAt && <><dt>Went out</dt><dd><b style={{ fontWeight: 600 }}>{dayLabel(p.publishedAt)}, {hm(p.publishedAt)}</b></dd></>
          : p.scheduledFor && <><dt>Goes out</dt><dd><b style={{ fontWeight: 600 }}>{dayLabel(p.scheduledFor)}, {hm(p.scheduledFor)}</b><span className="faint">{p.scheduleMode === "Exact time" ? "exact time" : p.scheduleMode === "Now" ? "post now" : "queue slot"}</span></dd></>}
        <dt>Channel</dt><dd>LinkedIn · {AUTHOR.first}</dd>
        {p.queueId && <><dt>Receipt ID</dt><dd className="mono faint">{p.queueId}</dd></>}
        {p.status === "failed" && <><dt>Why</dt><dd>{plainError(p.error)}</dd></>}
      </dl>
    </div>
  )
}

type MetricKey = keyof Post["metrics"]
/** One post's numbers with "as of"; a number the queue didn't report is "Not reported", never 0 (same rule as Published). */
export function Metrics({ p }: { p: Post }) {
  const val = (k: MetricKey, fmt: (v: number) => string = num) => {
    if (!p.metricsAsOf) return <span className="pend">Pending</span>
    const v = p.metrics[k]
    return v == null ? <span className="na" title="No number on the row yet">Not reported</span> : <span className="v">{fmt(v)}</span>
  }
  return (
    <div className="mets">
      <div className="met"><span className="k">Impressions</span>{val("impressions")}</div>
      <div className="met"><span className="k">Reactions</span>{val("reactions")}</div>
      <div className="met"><span className="k">Comments</span>{val("comments")}</div>
      <div className="met"><span className="k">Engagement</span>{val("engagementRate", (v) => `${(v * 100).toFixed(1)}%`)}</div>
      <div className="ft"><span>{p.metricsAsOf ? `As of ${dayLabel(p.metricsAsOf)}` : "Simulated post: no numbers"}</span></div>
    </div>
  )
}
