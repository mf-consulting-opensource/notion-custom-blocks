// PUBLISHED: newest first, the queue's numbers plainly with "as of"; a number
// the queue didn't report is "Not reported", never 0. The tiles are totals over all
// published posts; the column beside each post is that one post's numbers.
import { openExternalUrl } from "@notionhq/custom-blocks/navigation"
import { FeedCard, num } from "./cards.tsx"
import type { Post, Signal } from "./data.ts"
import { Icon } from "./icons.tsx"
import { dayLabel, hm } from "./time.ts"

type Props = { now: Date; posts: Post[]; signals: Map<string, Signal> }
type K = keyof Post["metrics"]

export function Published({ now, posts, signals }: Props) {
  const pubs = posts.filter((p) => p.status === "published").sort((a, b) => Date.parse(b.publishedAt ?? "0") - Date.parse(a.publishedAt ?? "0"))
  const asOf = pubs.map((p) => p.metricsAsOf).filter((x): x is string => Boolean(x)).sort().pop()
  const reported = (k: K) => pubs.filter((p) => p.metrics[k] != null)
  const sum = (k: K) => reported(k).reduce((t, p) => t + (p.metrics[k] ?? 0), 0)
  const maxI = Math.max(1, ...reported("impressions").map((p) => p.metrics.impressions!))
  const pending = (p: Post) => !p.metricsAsOf
  const val = (p: Post, k: K, fmt: (v: number) => string = num) => {
    if (pending(p)) return <span className="pend">Pending</span>
    const v = p.metrics[k]
    return v == null ? <span className="na" title="No number on the row yet">Not reported</span> : <span className="v">{fmt(v)}</span>
  }
  const nImp = reported("impressions").length
  return (
    <div className="pubpage">
      <div className="pub-in">
        <div className="pub-head"><h2>Published</h2><span className="faint" style={{ fontSize: 12.5 }}>Numbers from the rows{asOf ? ` · as of ${dayLabel(asOf)}` : ""}</span></div>
        <div className="tiles-h" title="Sums over every published post that has a number">All {pubs.length} post{pubs.length === 1 ? "" : "s"} <span className="faint">· totals</span></div>
        <div className="tiles">
          <div className="tile"><div className="k">Posts</div><div className="v">{pubs.length}</div><div className="s">{pubs.length && pubs[pubs.length - 1]!.publishedAt ? `since ${dayLabel(pubs[pubs.length - 1]!.publishedAt!)}` : "—"}</div></div>
          <div className="tile"><div className="k">Impressions</div><div className="v">{nImp ? num(sum("impressions")) : "—"}</div><div className="s">{nImp < pubs.length ? `${pubs.length - nImp} not reported yet` : " "}</div></div>
          <div className="tile"><div className="k">Reactions</div><div className="v">{reported("reactions").length ? num(sum("reactions")) : "—"}</div><div className="s">&nbsp;</div></div>
          <div className="tile"><div className="k">Comments</div><div className="v">{reported("comments").length ? num(sum("comments")) : "—"}</div><div className="s">&nbsp;</div></div>
        </div>
        {pubs.length ? (
          pubs.map((p) => (
            <div className="prow" key={p.key}>
              <FeedCard p={p} now={now} signal={p.signalIds[0] ? (signals.get(p.signalIds[0]) ?? null) : null} />
              <div className="mets">
                <div className="mets-h" title={`Numbers from this post's row${p.metricsAsOf ? `; these are from ${dayLabel(p.metricsAsOf)}, ${hm(p.metricsAsOf)}` : ""}.`}>
                  <b>This post</b><span className="faint">{p.metricsAsOf ? `as of ${dayLabel(p.metricsAsOf)}, ${hm(p.metricsAsOf)}` : "numbers pending"}</span>
                </div>
                <div className="met"><span className="k">Impressions</span>{val(p, "impressions")}</div>
                <div className={`ibar ${p.metrics.impressions != null ? "" : "na"}`} title="Impressions compared with your best post">{p.metrics.impressions != null && <i style={{ width: `${(p.metrics.impressions / maxI) * 100}%` }} />}</div>
                {p.metrics.impressions != null && pubs.length > 1 && <div className="ibar-cap">vs. best post</div>}
                <div className="met" style={{ marginTop: 4 }}><span className="k">Reactions</span>{val(p, "reactions")}</div>
                <div className="met"><span className="k">Comments</span>{val(p, "comments")}</div>
                <div className="met"><span className="k">Reach</span>{val(p, "reach")}</div>
                <div className="met"><span className="k">Engagement</span>{val(p, "engagementRate", (v) => `${(v * 100).toFixed(1)}%`)}</div>
                {p.media.some((m) => m.kind === "video") && <div className="met"><span className="k">Video views</span>{val(p, "videoViews")}</div>}
                <div className="ft">
                  <span>{p.metricsAsOf ? "From the row's metrics properties" : "Simulated post: no numbers"}</span>
                  {p.url && <button className="btn sm" onClick={() => void openExternalUrl(p.url!)}><Icon name="link" /> Open on LinkedIn</button>}
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="empty"><b>Nothing published yet.</b>Simulated posts show here once their time comes.</div>
        )}
      </div>
    </div>
  )
}
