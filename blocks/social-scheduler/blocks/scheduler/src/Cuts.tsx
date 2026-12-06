// CUTS: the Inbox's Cuts tab (Cuts rows at Ready to Post) and the cut beside a
// draft in Write. No video preview: the block sandbox blocks outside origins, so
// the card shows frame, length, lens and summary and links out to Source (the
// source video) and Cut File.
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import { pageId } from "./pageId.ts"
import type { CutState } from "./lib/cut-list.ts"
import { clock, cutFacts, hook } from "./cards.tsx"
import type { Cut, Post } from "./data.ts"
import { Icon } from "./icons.tsx"
import { whenShort } from "./time.ts"

export type CutItem = Cut & CutState

const ext = (href: string) => (e: React.MouseEvent) => {
  e.preventDefault()
  void openExternalUrl(href)
}

/** Dropped and stale notes: the cut stays listed, with the reason. */
export function CutNotes({ c }: { c: Pick<CutItem, "stale" | "status"> }) {
  return (
    <>
      {c.status === "Dropped" && <div className="cut-note"><Icon name="warn" /><span><b>Dropped.</b> This cut was dropped. The scheduler leaves any schedule as it is: take the post out of the queue yourself if it shouldn't go out.</span></div>}
      {c.stale && <div className="cut-note"><Icon name="warn" /><span><b>Stale.</b> A newer cut of this video was made from a different final, so its timestamps may be off.</span></div>}
    </>
  )
}

export function CutRow({ c, on, now, onSelect }: { c: CutItem; on: boolean; now: Date; onSelect: (e: React.MouseEvent) => void }) {
  return (
    <button data-key={c.key} className={`srow ${on ? "on" : ""} ${c.used ? "dim" : ""}`} onClick={onSelect}>
      <span className="sic"><Icon name="film" /></span>
      <span style={{ minWidth: 0 }}>
        <div className="st">{c.name || "Untitled cut"}</div>
        <div className="sm">{cutFacts(c) || "Social cut"}{c.created ? ` · ${whenShort(c.created, now)}` : ""}</div>
      </span>
      <span className="sr">
        {c.used ? <span className="state-tag">Used</span> : c.stale ? <span className="state-tag warn">Stale</span> : null}
        <kbd>↵</kbd>
      </span>
    </button>
  )
}

/** The cut's side panel: in the Inbox (with Write from cut) and beside a draft in Write. */
export function CutPanel(props: { cut: CutItem; posts: Post[]; here?: string; now: Date; onOpen: (key: string) => void; onHide?: () => void; actions?: React.ReactNode }) {
  const { cut: c, posts, here, now } = props
  return (
    <>
      {props.onHide && (
        <div className="sp-top"><Icon name="film" /> Social cut<span className="sp" /><button className="ib" onClick={props.onHide} title="Hide (S)"><Icon name="x" /></button></div>
      )}
      <h3>{c.name || "Untitled cut"}</h3>
      <div className="meta">
        <span>{cutFacts(c) || "Social cut"}</span>
        {c.start != null && <>·<span>at {clock(c.start)}</span></>}
        {c.created && <>·<span>{whenShort(c.created, now)}</span></>}
      </div>
      <CutNotes c={c} />
      {c.summary && <div className="body">{c.summary}</div>}
      {c.source && (
        <a className="src" href={c.source} title={c.source} onClick={ext(c.source)}><Icon name="ext" /><span>Watch the source{c.start != null ? ` from ${clock(c.start)}` : ""}</span></a>
      )}
      {c.cutFile && (
        <a className="src" href={c.cutFile} title={c.cutFile} onClick={ext(c.cutFile)}><Icon name="film" /><span>Open the cut file</span></a>
      )}
      <button className="src" onClick={() => void openPage(pageId(c.key), { mode: "side_peek" })}><Icon name="page" /><span>Open the cut</span></button>
      <div className="sp-sec">Posts from this cut</div>
      {posts.length ? (
        posts.map((p) => (
          <button key={p.key} className={`lp ${p.key === here ? "here" : ""}`} onClick={() => props.onOpen(p.key)}>
            <span className="t">{hook(p.text) || "New post"}</span>
            <span className="m">{p.key === here && p.status === "draft" ? "Writing" : p.status === "draft" ? "Draft" : p.status}</span>
          </button>
        ))
      ) : (
        <div className="calm" style={{ padding: "2px 0" }}>{here ? "This is the first" : "None yet"}</div>
      )}
      {props.actions && <div className="sp-acts">{props.actions}</div>}
    </>
  )
}
