// WRITE: write inside a lifelike feed card. Live "…more" fold with a hook
// warning, media from the row's Media property (side peek), Pick time / Post
// now / Next slot, the queue receipt from row fields, Undo, and plain failure
// states. Post now asks once more ("Simulate posting now?") before it sends.
// The card's top line carries the post's actions: Edit text · Change time ·
// Back to draft · Delete on a queued post, Delete on a draft or failed one.
import { AUTHOR } from "./author.ts"
import { OpenRow } from "./OpenRow.tsx"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { FOLD, foldInfo } from "./lib/fold.ts"
import { markCopy, sentText } from "./lib/mentions.ts"
import { Acts, CardHeader, CutLine, CutMedia, hook, MediaArt, num, plainError, RATIO, SigLine, Stamp, TimeLine } from "./cards.tsx"
import { postingNow, useMentions, type Cut, type Post, type Signal } from "./data.ts"
import { AddMention, MarkedText, MentionPicker, UnregisteredHint } from "./Mentions.tsx"
import { Icon } from "./icons.tsx"
import { dayLabel, hm, longWhen, relShort } from "./time.ts"

export type View = "desktop" | "mobile"

export type WriteProps = {
  now: Date
  post: Post | null
  text: string
  intendedAt: string | null
  signal: Signal | null
  /** The social cut this post is written from: the source line, and the post's fixed media. */
  cut?: Cut | null
  drafts: Post[]
  queued: Post[]
  failed: Post[]
  saving: boolean
  view: View
  slot: string | null
  fresh: { undo: boolean } | null
  panel: React.ReactNode
  onText: (v: string) => void
  onOpen: (key: string) => void
  onNew: () => void
  onNext: () => void
  /** Publish at once; called on the confirming second click. Resolves false when the request didn't reach the row. */
  onPostNow: () => Promise<boolean>
  onPick: () => void
  onMedia: () => void
  onView: (v: View) => void
  onUndo: () => void
  onUnschedule: () => void
  onRetry: () => void
  /** A queued post's text is being edited (held locally until Update in the queue). */
  editing: boolean
  onEdit: () => void
  onCommitEdit: () => void
  onCancelEdit: () => void
  /** Delete = archive the row (a queued post leaves the queue first); Undo comes as a toast. */
  onDelete: (p: Post) => void
  onWeek: () => void
  onPublished: () => void
  onTogglePanel: (() => void) | null
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
}

export function Write(props: WriteProps) {
  const { post, view } = props
  const status = post?.status ?? "draft"
  const editable = status === "draft" || status === "failed"
  return (
    <div className={`write ${props.panel ? "withsig" : ""}`}>
      <Rail {...props} />
      <section className="stage">
        <Editor {...props} editable={editable} />
        <div className="tools">
          {editable && !props.cut && (
            <>
              <button className="btn sm" onClick={props.onMedia} title="Opens this post's row in Notion's side peek">
                <Icon name="img" /> {post?.media.length ? "Replace media" : "Add media"} <kbd>M</kbd>
              </button>
              <span className="sep" />
            </>
          )}
          {props.onTogglePanel && !props.panel && (
            <>
              <button className="btn sm" onClick={props.onTogglePanel}><Icon name="signal" /> Signal <kbd>S</kbd></button>
              <span className="sep" />
            </>
          )}
          <div className="seg">
            <button className={view === "desktop" ? "on" : ""} onClick={() => props.onView("desktop")}>Desktop</button>
            <button className={view === "mobile" ? "on" : ""} onClick={() => props.onView("mobile")}>Mobile</button>
          </div>
          <kbd>D</kbd>
          <span className="sep" />
          <span className={`cnt ${sentText(props.text).length > 2800 ? "warn" : ""}`}>{num(sentText(props.text).length)} / 3,000</span>
          <span className="sep" />
          {props.editing ? (
            <span className="saved ing" title="Held here until Update in the queue"><i />{props.text !== post?.text ? "Not sent to the queue yet" : "Editing"}</span>
          ) : (
            <span className={`saved ${props.saving ? "ing" : ""}`}><i />{props.saving ? "Saving…" : "Saved"}</span>
          )}
        </div>
        <div className="dock"><Dock {...props} /></div>
      </section>
      {props.panel && <aside className="sigp">{props.panel}</aside>}
    </div>
  )
}

const DELETE_TIP = "Delete — archives the row in Notion. Undo, or restore it from Notion"

function Rail({ drafts, queued, failed, post, now, onOpen, onNew, onDelete }: WriteProps) {
  const item = (p: Post, meta: React.ReactNode, deletable = false) => (
    <div key={p.key} className="riw">
      <button className={`ri ${post?.key === p.key ? "on" : ""}`} onClick={() => onOpen(p.key)}>
        <div className="t">{hook(p.text) || "New post"}</div>
        <div className="m">{meta}</div>
      </button>
      {deletable && p.account === "Personal" && <button className="ib del" onClick={() => onDelete(p)} title={DELETE_TIP} aria-label="Delete"><Icon name="trash" /></button>}
    </div>
  )
  const none = <div className="calm" style={{ padding: "4px 8px" }}>None</div>
  return (
    <aside className="rail">
      <button className="newbtn" onClick={onNew}><Icon name="plus" /> New post <kbd>N</kbd></button>
      <h4>Drafts</h4>
      {drafts.length ? drafts.map((p) => item(p, p.text.trim() ? `${num(p.text.length)} chars` : "Empty", true)) : none}
      <h4>Queued</h4>
      {queued.length ? queued.map((p) => item(p, p.scheduledFor ? relShort(p.scheduledFor, now) : p.status === "sending" ? "Sending…" : "")) : none}
      {failed.length > 0 && (
        <>
          <h4>Didn't go out</h4>
          {failed.map((p) => item(p, <><span className="fdot" />{p.scheduledFor ? relShort(p.scheduledFor, now) : "Needs you"}</>, true))}
        </>
      )}
    </aside>
  )
}

function Editor(props: WriteProps & { editable: boolean }) {
  const { post, text, view, editable, now, signal } = props
  const width = view === "desktop" ? 555 : 360
  const mirror = useRef<HTMLDivElement>(null)
  const measure = useRef<HTMLDivElement>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const tw = useRef<HTMLDivElement>(null)
  const [fold, setFold] = useState<ReturnType<typeof foldInfo>>(null)
  const [y, setY] = useState(0)
  const [noteTop, setNoteTop] = useState(-2)
  // Mentions: @Names coloured in the editor, @-autocomplete, the unregistered hint (Mentions.tsx).
  const registry = useMentions()
  const marks = markCopy(text, registry)
  const [adding, setAdding] = useState<string | null>(null)
  // Re-measure when the card's width settles (Desktop/Mobile animates the shell; panels and window resizes too).
  const [boxWidth, setBoxWidth] = useState(0)
  useLayoutEffect(() => {
    const el = tw.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBoxWidth(Math.round(e!.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useLayoutEffect(() => {
    const meas = measure.current
    if (!meas) return
    const lines = (s: string) => {
      meas.textContent = s || "​"
      return Math.max(1, Math.round(meas.offsetHeight / 20))
    }
    setFold(foldInfo(text, lines, FOLD[view]))
  }, [text, view, width, boxWidth])

  useLayoutEffect(() => {
    if (!fold || !marker.current || !tw.current) return
    const lineTop = Math.round(marker.current.offsetTop / 20) * 20
    const yy = text.slice(0, fold.cut).endsWith("\n") ? lineTop : lineTop + 20
    setY(yy)
    setNoteTop(tw.current.offsetTop + yy - 9)
  }, [fold, text, boxWidth])

  const above = fold ? text.slice(0, fold.cut) : text
  const below = fold ? text.slice(fold.cut) : ""
  const status = post?.status ?? "draft"
  const typing = editable || props.editing
  return (
    <div className="shell" style={{ width }}>
      <article className={`fc ed ${status}`} id="card">
        {post && <Stamp p={post} actions={<StampActions {...props} />} {...(props.editing ? { note: "Editing" } : {})} />}
        <SigLine signal={signal} />
        <CutLine cut={props.cut ?? null} />
        <CardHeader
          time={post ? <TimeLine p={post} now={now} /> : <><Icon name="clock" /> Draft</>}
          onTime={editable || status === "scheduled" ? props.onPick : undefined}
          title={editable ? "Click the timestamp to schedule (⇧⌘↵)" : status === "scheduled" ? "Change time" : undefined}
        />
        <div className="tw" ref={tw}>
          <div className="tint" style={{ height: fold ? y + 14 : 0 }} />
          <div className="mirror" ref={mirror}>
            {fold ? (
              <>
                <span className="ab"><MarkedText text={above} from={0} marks={marks} /></span>
                <span ref={marker} />
                <span className="bl"><MarkedText text={below} from={above.length} marks={marks} /></span>
              </>
            ) : (
              <MarkedText text={text} from={0} marks={marks} />
            )}
            {"​"}
          </div>
          <textarea
            ref={props.textareaRef}
            readOnly={!typing}
            spellCheck
            placeholder="Start with the hook."
            aria-label="Post text"
            value={text}
            onChange={(e) => props.onText(e.target.value)}
          />
          <div className={`fold ${fold ? "" : "off"} ${fold?.mid ? "warn" : ""}`} style={{ top: y }} />
          <span className={`more ${fold ? "" : "off"} ${fold?.mid ? "warn" : ""}`} style={{ top: y - 9 }}>…more</span>
          <div className="measure" ref={measure} aria-hidden="true" />
          {typing && <MentionPicker text={text} registry={registry} textareaRef={props.textareaRef} onText={props.onText} adding={adding} onAdding={setAdding} />}
        </div>
        {typing && <UnregisteredHint marks={marks} text={text} onAdd={setAdding} />}
        {typing && adding !== null && <AddMention name={adding} registry={registry} onClose={() => setAdding(null)} />}
        {post?.status === "failed" && (
          <div className="fail-box">
            <b>{plainError(post.error)}</b>
            {post.error && plainError(post.error) !== post.error && <div className="raw">The queue said: {post.error}</div>}
            <div className="acts">
              <button className="btn sm line" onClick={props.onRetry}><Icon name="retry" /> Retry now</button>
              <button className="btn sm line" onClick={props.onPick}><Icon name="cal" /> Pick a new time</button>
            </div>
          </div>
        )}
        {post?.status === "scheduled" && post.error && !props.editing && (
          <div className="hint"><b>The queue didn't take the last change.</b> {plainError(post.error)}</div>
        )}
        {post?.deferred && post.error && (
          <div className="hint"><b>Large video.</b> Notion can't copy it within its time limit, so it waits for a run outside Notion: <code>{post.error.replace(/^.*Run: /, "")}</code></div>
        )}
        {props.cut ? <CutMedia cut={props.cut} /> : <MediaSlot {...props} />}
        <Acts />
      </article>
      <div className={`note ${!fold ? (text.trim() ? "" : "off") : fold.mid ? "warn" : ""}`} style={{ top: fold ? noteTop : -2 }}>
        {!fold ? (
          <><b>No “…more”</b>The whole post shows.</>
        ) : fold.mid ? (
          <><b>Cut mid-sentence</b>Readers stop at <q>{fold.tail}</q>. End the thought above the line.</>
        ) : (
          <><b>Hook lands whole</b>{fold.chars} characters above the fold.</>
        )}
      </div>
    </div>
  )
}

/** The top line's icon actions: one place for everything you'd do to this post. */
function StampActions({ post, editing, onEdit, onPick, onUnschedule, onDelete }: WriteProps) {
  // The block acts only on Personal rows (other accounts can show up through the Send Status query).
  if (!post || editing || post.account !== "Personal") return null
  const del = <button className="ib danger" onClick={() => onDelete(post)} title={DELETE_TIP} aria-label="Delete"><Icon name="trash" /></button>
  if (post.status === "scheduled") {
    return (
      <>
        <button className="ib" onClick={onEdit} title="Edit the text (E) — the queue keeps the time and media" aria-label="Edit text"><Icon name="edit" /></button>
        <button className="ib" onClick={onPick} title="Change time" aria-label="Change time"><Icon name="cal" /></button>
        <button className="ib" onClick={onUnschedule} title="Back to draft — takes it out of the queue" aria-label="Back to draft"><Icon name="undo" /></button>
        {del}
      </>
    )
  }
  return post.status === "draft" || post.status === "failed" ? del : null
}

/** Feed preview only: the ratio picker shows how LinkedIn's feed would frame the image; nothing reaches the queue. Defaults to the image's own ratio. */
function MediaSlot({ post, editable, onMedia }: WriteProps & { editable: boolean }) {
  const [natural, setNatural] = useState<Record<string, number>>({})
  const [crop, setCrop] = useState<Record<string, string>>({})
  const m = post?.media[0]
  if (!m) return editable ? <button className="addm" onClick={onMedia}><Icon name="img" /> Add media <kbd>M</kbd></button> : null
  const nr = natural[m.name] ?? (m.kind === "document" ? 4 / 3 : 4 / 5)
  const c = crop[m.name] ?? "Original"
  const cr = c === "Original" ? nr : RATIO[c]!
  const w = cr < nr ? (cr / nr) * 100 : 100
  const h = cr < nr ? 100 : (nr / cr) * 100
  const full = Math.abs(cr - nr) < 0.02
  const guide: Record<string, string> = { Original: "the image as it is", "4:5": "4:5 · tallest in the feed", "1:1": "1:1 · square", "16:9": "16:9 · renders small in the feed" }
  const extra = post!.media.length > 1 ? ` · +${post!.media.length - 1} more` : ""
  return (
    <>
      <div className="fc-media mbox" style={{ aspectRatio: String(nr) }}>
        <MediaArt key={m.name} m={m} onRatio={(r) => setNatural((s) => ({ ...s, [m.name]: r }))} />
        {editable && (m.kind === "image" || m.kind === "video") && (
          <>
            <div className={`frame ${full ? "full" : ""}`} style={{ width: `${w}%`, height: `${h}%` }} />
            <div className="ratios" title="Feed preview only: the original is kept image">
              {["Original", "4:5", "1:1", "16:9"].map((r) => (
                <button key={r} className={c === r ? "on" : ""} onClick={() => setCrop((s) => ({ ...s, [m.name]: r }))}>{r}</button>
              ))}
            </div>
          </>
        )}
      </div>
      {editable && (m.kind === "image" || m.kind === "video") && (
        <div className="mguide" style={{ borderTop: "1px solid var(--line)" }}>
          <Icon name="img" />
          <span>Feed preview · {guide[c]}{full ? "" : " · edges outside the frame would be cut"} · the original is kept</span>
          <span className="sp" style={{ flex: 1 }} />
          <span className="faint">{m.name}{extra}</span>
        </div>
      )}
    </>
  )
}

const ARM_MS = 4000

/**
 * Post now, in two clicks: the first arms it ("Simulate posting now?"), a second within
 * 4 s sends; after that it stays disabled unless the request couldn't be written. Remount it (key) when the post or its text changes.
 */
export function PostNowButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "armed" | "sent">("idle")
  // The window is checked on the click itself; the timer only resets the label.
  const armedAt = useRef(0)
  useEffect(() => {
    if (state !== "armed") return
    const t = setTimeout(() => setState("idle"), ARM_MS)
    return () => clearTimeout(t)
  }, [state])
  if (state === "sent") return <button className="btn line" disabled><span className="spin" /> Posting…</button>
  if (state === "armed") {
    return (
      <button className="btn line danger" disabled={disabled} title="Click again to simulate publishing at once" onClick={() => {
          if (Date.now() - armedAt.current > ARM_MS) {
            armedAt.current = Date.now()
            return
          }
          setState("sent")
          // Back to idle when the request didn't reach the row, so a second try is possible.
          void onConfirm().then((ok) => !ok && setState("idle"), () => setState("idle"))
        }}>
        Simulate posting now?
      </button>
    )
  }
  return <button className="btn line" disabled={disabled} title="Simulate publishing at once (asks once more)" onClick={() => {
    armedAt.current = Date.now()
    setState("armed")
  }}>Post now</button>
}

/** A post-now the queue took: it is going out, so there is nothing to move or take back. */
function PostingNowReceipt({ post, signal }: { post: Post; signal: Signal | null }) {
  return (
    <div className="dockin">
      <div className="rc">
        <div className="rc-h"><span className="spin" />Simulating the post now</div>
        <dl>
          <dt>Simulated</dt><dd><b style={{ fontWeight: 600 }}>{post.scheduledFor ? `${dayLabel(post.scheduledFor)}, ${hm(post.scheduledFor)}` : "just now"}</b><span className="faint">post now</span></dd>
          <dt>Channel</dt><dd>LinkedIn · {AUTHOR.first}</dd>
          {signal && <><dt>Signal</dt><dd style={{ minWidth: 0 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 440 }}>{signal.title}</span></dd></>}
          <dt>Receipt ID</dt><dd className="mono faint">{post.queueId}</dd>
        </dl>
      </div>
      <div className="rc-acts"><span className="muted" style={{ fontSize: 12.5 }}>Sending is simulated: nothing goes to LinkedIn.</span></div>
    </div>
  )
}

function Dock(props: WriteProps) {
  const { post, now, slot, intendedAt, text, signal, fresh } = props
  const chans = <div className="chans"><span className="chan" title="Simulated channel"><i />LinkedIn · {AUTHOR.first}</span></div>
  if (post && postingNow(post) && post.sendStatus === "Scheduled") return <PostingNowReceipt post={post} signal={signal} />
  if (post?.status === "sending") {
    return (
      <div className="dockin"><div className="bar">{chans}
        <button className="btn primary" disabled>{post.deferred ? <><Icon name="clock" /> Waiting for a run outside Notion</> : <><span className="spin" /> {post.pendingAction === "unschedule" ? "Taking it out of the queue…" : post.pendingAction === "reschedule" ? "Moving it…" : post.pendingAction === "edit" ? "Updating in the queue…" : postingNow(post) ? "Simulating the post…" : "Sending to the queue…"}</>}</button>
      </div></div>
    )
  }
  if (post?.status === "scheduled" && props.editing) {
    const changed = text !== post.text
    return (
      <div className="dockin"><div className="bar">{chans}
        <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>Text only — the queue keeps the time and media. To change media, use Back to draft.</span>
        <button className="btn" onClick={props.onCancelEdit}>Cancel</button>
        <button className="btn primary" disabled={!changed} onClick={props.onCommitEdit}>Update in the queue <kbd>⌘↵</kbd></button>
      </div></div>
    )
  }
  if (post?.status === "scheduled" && post.scheduledFor) {
    const queue = post.scheduleMode !== "Exact time"
    return (
      <div className="dockin">
        <div className="rc">
          <div className="rc-h"><span className="ok"><Icon name="check" /></span>Simulated receipt <span className="muted">· {fresh ? "just now" : `${dayLabel(post.lastEdited)}, ${hm(post.lastEdited)}`}</span></div>
          <dl>
            <dt>Goes out</dt><dd><b style={{ fontWeight: 600 }}>{longWhen(post.scheduledFor)}</b><span className="faint">{queue ? "queue slot" : "exact time"}</span></dd>
            <dt>Channel</dt><dd>LinkedIn · {AUTHOR.first}</dd>
            {signal && <><dt>Signal</dt><dd style={{ minWidth: 0 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 440 }}>{signal.title}</span></dd></>}
            <dt>Receipt ID</dt><dd className="mono faint">{post.queueId}</dd>
          </dl>
        </div>
        <div className="rc-acts">
          {fresh && <button className="btn primary sm" onClick={props.onNew}>Write the next one <kbd>N</kbd></button>}
          <button className="btn sm" onClick={props.onWeek}>See the week <kbd>3</kbd></button>
          <OpenRow page={post.ref} label />
          <button className="btn sm" onClick={props.onPick}>Change time</button>
          <span className="sp" />
          {fresh?.undo ? <button className="btn sm" onClick={props.onUndo}>Undo <kbd>⌘Z</kbd></button> : <button className="btn sm danger" onClick={props.onUnschedule}>Back to draft</button>}
        </div>
      </div>
    )
  }
  if (post?.status === "published") {
    return (
      <div className="dockin"><div className="bar">
        <span className="pill pub"><Icon name="check" /> Simulated · published{post.publishedAt ? ` ${dayLabel(post.publishedAt)}, ${hm(post.publishedAt)}` : ""}</span>
        <span className="muted" style={{ fontSize: 12.5, flex: 1 }}>{post.metrics.impressions != null ? `${num(post.metrics.impressions)} impressions` : ""}</span>
        <button className="btn sm line" onClick={props.onPublished}>Numbers <kbd>4</kbd></button>
      </div></div>
    )
  }
  const target = intendedAt ?? slot
  const empty = !text.trim() && !post?.media.length && !props.cut
  return (
    <div className="dockin"><div className="bar">{chans}
      <button className="btn" onClick={props.onPick}>Pick time <kbd>⇧⌘↵</kbd></button>
      {/* Not for a failed post the queue still holds: that one goes out through Retry now. */}
      <PostNowButton key={`${post?.key ?? "new"}|${text}`} disabled={empty || Boolean(post?.queueId)} onConfirm={props.onPostNow} />
      <button className="btn primary" disabled={empty || !target} onClick={props.onNext}>
        {intendedAt ? "Schedule" : "Next slot"} · {target ? relShort(target, now) : "none free"} <kbd>⌘↵</kbd>
      </button>
    </div></div>
  )
}
