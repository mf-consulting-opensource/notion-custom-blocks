// The simulated publisher's rules, pure. It answers the Send Request tokens the block
// writes and fills the same row fields a real publisher would, but nothing leaves Notion:
// every receipt it writes says "Simulated". A real publisher follows the same contract
// (see AGENTS.md, "Publishing for real").
import type { Post } from "./data.ts"
import { dayLabel, hm, nextFreeSlot } from "./time.ts"

export type Facts = Pick<Post, "key" | "account" | "sendStatus" | "queueId" | "scheduledFor" | "scheduleMode" | "requestedTime" | "request">

/** What the simulation writes to a post's row. `""` clears a text, `null` clears a date. */
export type RowPatch = {
  sendStatus?: "Scheduled" | "Sent" | "Error" | "Unscheduled"
  linkedinStatus?: "Draft" | "Scheduled" | "Published"
  queueId?: string
  scheduledFor?: string | null
  date?: string
  sendRequest?: string
  sendError?: string
  receipt?: string
}

const at = (iso: string) => `${dayLabel(iso)}, ${hm(iso)}`
const NOT_SENT = "nothing was sent to LinkedIn"
/** Same request, same ID: two open copies of the page write the same receipt. */
export const receiptId = (requestId: string) => `SIM-${requestId.replace(/-/g, "").slice(0, 8).toUpperCase()}`

/** A queued post whose time has come, with nothing else pending. */
export const isDue = (p: Facts, now: string) =>
  p.account === "Personal" && !p.request && p.sendStatus === "Scheduled" && p.scheduledFor !== null && Date.parse(p.scheduledFor) <= Date.parse(now)

/** True when the simulation has something to write for this row. */
export const needsWork = (p: Facts, now: string) => (p.account === "Personal" && p.request !== null) || isDue(p, now)

/** The row's next state, or null when there is nothing to do. `taken`: other queued posts' times. */
export function simulate(p: Facts, taken: string[], now: string): RowPatch | null {
  if (!needsWork(p, now)) return null
  const published = (when: string, id: string): RowPatch => ({
    sendStatus: "Sent",
    linkedinStatus: "Published",
    queueId: id,
    scheduledFor: when,
    date: when,
    sendRequest: "",
    sendError: "",
    receipt: `Simulated · published ${at(when)} · ${NOT_SENT}`,
  })
  const r = p.request
  if (!r) return published(p.scheduledFor!, p.queueId || receiptId(p.key))
  const id = p.queueId || receiptId(r.id)

  // Already out: nothing can change any more, so only the request is cleared.
  if (p.sendStatus === "Sent") return { sendRequest: "" }
  if (r.action === "unschedule")
    return { sendStatus: "Unscheduled", linkedinStatus: "Draft", queueId: "", scheduledFor: null, sendRequest: "", sendError: "", receipt: "" }
  if (r.action === "edit") {
    // Only a queued post has text in the queue to update.
    if (p.sendStatus !== "Scheduled" || !p.scheduledFor) return { sendRequest: "" }
    return { sendRequest: "", sendError: "", receipt: `Simulated · text updated, still queued for ${at(p.scheduledFor)} · ${NOT_SENT}` }
  }
  if (r.action === "dryrun") return { sendRequest: "" }

  // send, reschedule, retry: they all end with a time.
  if (p.scheduleMode === "Now" || r.action === "retry") return published(now, id)
  const when = p.scheduleMode === "Exact time" ? p.requestedTime : nextFreeSlot(new Date(now), taken)
  const problem = !when ? "No free slot in the queue. Pick a time." : Date.parse(when) <= Date.parse(now) ? "That time has passed. Pick a later one." : null
  if (problem) {
    // A queued post that can't move stays where it was; a draft shows as not sent.
    if (p.sendStatus === "Scheduled") return { sendRequest: "", sendError: problem }
    return { sendStatus: "Error", linkedinStatus: "Draft", sendRequest: "", sendError: problem, receipt: `Simulated · not queued · ${problem}` }
  }
  return {
    sendStatus: "Scheduled",
    linkedinStatus: "Scheduled",
    queueId: id,
    scheduledFor: new Date(when!).toISOString(),
    sendRequest: "",
    sendError: "",
    receipt: `Simulated · queued for ${at(when!)} · ${NOT_SENT}`,
  }
}
