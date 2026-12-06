// Seed → Notion rows: the API property values for each database, by manifest key
// (src/manifest.ts maps keys to property names). Used by scripts/seed.mjs and by the
// local preview's in-memory rows.
import { AUTHOR } from "../blocks/scheduler/src/author.ts"
import { dayLabel, hm } from "../blocks/scheduler/src/time.ts"
import { dayBefore, type Seed } from "./seed.ts"

type Props = Record<string, unknown>
const title = (s: string) => ({ title: [{ text: { content: s } }] })
const rich = (s: string) => ({ rich_text: s ? [{ text: { content: s } }] : [] })
const select = (name: string) => ({ select: { name } })
const status = (name: string) => ({ status: { name } })
const date = (start: string) => ({ date: { start } })

export const signalRow = (s: Seed["signals"][number], now: Date): Props => ({
  title: title(s.title),
  status: status(s.status),
  capturedBy: { multi_select: [{ name: s.by === "Agent" ? "Agent" : AUTHOR.first }] },
  capturedDate: date(dayBefore(now, s.daysAgo)),
  sourceType: select(s.type),
  notes: rich(s.notes),
})

export const cutRow = (c: Seed["cuts"][number]): Props => ({
  name: title(c.name),
  status: select("Ready to Post"),
  cutId: rich(c.cutId),
  start: { number: c.start },
  length: { number: c.length },
  frame: select(c.frame),
  lens: select(c.lens),
  summary: rich(c.summary),
})

export const mentionRow = (m: Seed["mentions"][number]): Props => ({ name: title(m.name), kind: select(m.kind), urn: rich(m.urn) })

/** `ids`: page ids by seed ref (signals, cuts). `uploads`: file upload ids by file name. */
export function postRow(p: Seed["posts"][number], n: number, now: Date, ids: Record<string, string>, uploads: Record<string, string>): Props {
  const out = p.state === "published"
  const queued = p.state === "queued"
  const at = p.at ? `${dayLabel(p.at)}, ${hm(p.at)}` : ""
  return {
    title: title(p.title),
    content: rich(p.text),
    account: select("Personal"),
    linkedinStatus: status(out ? "Published" : queued ? "Scheduled" : "Draft"),
    writtenBy: select(AUTHOR.first),
    ...(p.signal ? { signal: { relation: [{ id: ids[p.signal] }] } } : {}),
    ...(p.cut ? { socialCut: { relation: [{ id: ids[p.cut] }] } } : {}),
    ...(p.image ? { media: { files: [{ type: "file_upload", file_upload: { id: uploads[p.image] }, name: p.image }] } } : {}),
    ...(p.at
      ? {
          sendStatus: select(out ? "Sent" : "Scheduled"),
          scheduledFor: date(p.at),
          scheduleMode: select(p.mode ?? "Next slot"),
          queueId: rich(`SIM-SEED${String(n + 1).padStart(4, "0")}`),
          receipt: rich(`Simulated · ${out ? "published" : "queued for"} ${at} · nothing was sent to LinkedIn`),
        }
      : {}),
    ...(out ? { date: date(p.at!) } : {}),
    ...(p.metrics
      ? {
          impressions: { number: p.metrics.impressions },
          reactions: { number: p.metrics.reactions },
          comments: { number: p.metrics.comments },
          reach: { number: p.metrics.reach },
          engagementRate: { number: p.metrics.engagementRate },
          metricsAsOf: date(new Date(+now - 6 * 3600_000).toISOString()),
        }
      : {}),
  }
}
