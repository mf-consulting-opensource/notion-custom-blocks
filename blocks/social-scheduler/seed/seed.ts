// The fictional starting state, with every time relative to `now` (in TZ, time.ts), so
// seeding on any day gives the same picture: posts already out, a queue with a gap, drafts.
// People, companies and numbers are invented.
import { addDays, zonedParts, zonedToUtc } from "../blocks/scheduler/src/lib/next-slot.ts"
import { TZ } from "../blocks/scheduler/src/time.ts"

export type SeedSignal = { ref: string; title: string; status: "Unprocessed" | "In Use" | "Used"; by: "Mara" | "Agent"; daysAgo: number; type: string; notes: string }
export type SeedCut = { ref: string; name: string; cutId: string; start: number; length: number; frame: "4:5" | "16:9"; lens: string; summary: string }
export type SeedMention = { name: string; kind: "Person" | "Organization"; urn: string }
export type SeedPost = {
  title: string
  text: string
  state: "draft" | "queued" | "published"
  /** ISO time of a queued or published post. */
  at?: string
  mode?: "Next slot" | "Exact time"
  signal?: string
  cut?: string
  image?: string
  metrics?: { impressions: number; reactions: number; comments: number; reach: number; engagementRate: number }
}
export type Seed = { signals: SeedSignal[]; cuts: SeedCut[]; mentions: SeedMention[]; posts: SeedPost[] }

/** The nth weekday's 09:45 slot after now (n ≥ 1) or before now (n ≤ -1). */
export function weekdaySlot(now: Date, n: number, hour = 9, minute = 45): string {
  const today = zonedParts(now.toISOString(), TZ)
  const step = Math.sign(n)
  let left = Math.abs(n)
  for (let i = 0; ; i += step) {
    const d = addDays(today, i)
    const dow = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()
    if (dow === 0 || dow === 6) continue
    const at = zonedToUtc({ ...d, hour, minute }, TZ)
    if (step > 0 ? Date.parse(at) <= +now : Date.parse(at) >= +now) continue
    if (--left === 0) return at
  }
}

export function seed(now: Date): Seed {
  return {
    signals: [
      { ref: "handoff", title: "Handoffs fail at the second question, not the first", status: "Unprocessed", by: "Mara", daysAgo: 0, type: "Manual", notes: "Third workshop in a row where the same thing happened.\n\nEveryone can explain what they hand over. Nobody can say what happens when the other person has a question two days later.\n\nAngle: write the second question into the handoff. That one line saved the Pellwick team a meeting a week." },
      { ref: "status", title: "Pellwick Bakery dropped its Monday status meeting", status: "Unprocessed", by: "Agent", daysAgo: 1, type: "Meeting", notes: "Jonas said they cancelled it after the board had been current for three weeks.\n\nQuote: “We were reading the board to each other.”" },
      { ref: "template", title: "People copy the template and skip the thinking", status: "Unprocessed", by: "Mara", daysAgo: 2, type: "Manual", notes: "Two new clients arrived with a 40-column tracker they had downloaded. Both used four columns." },
      { ref: "demo", title: "A five-minute demo beat the twelve-page proposal", status: "Unprocessed", by: "Mara", daysAgo: 4, type: "Meeting", notes: "Sent the proposal on Monday and heard nothing. Showed a rough version on Thursday, yes on the call." },
      { ref: "names", title: "Name the person, not the department", status: "In Use", by: "Agent", daysAgo: 5, type: "Article", notes: "Tasks owned by “Marketing” sat for nine days on average in the Larkmoor sample. Tasks owned by a person sat for two." },
      { ref: "archive", title: "Old projects make new ones look late", status: "Used", by: "Mara", daysAgo: 12, type: "Manual", notes: "Archiving 60 finished projects changed how the whole board felt." },
    ],
    cuts: [
      { ref: "board", name: "We were reading the board to each other", cutId: "calm-ops-12/a", start: 412, length: 38, frame: "4:5", lens: "story", summary: "Jonas from Pellwick Bakery on the week they cancelled the Monday meeting, and what they check instead." },
      { ref: "one-owner", name: "One owner beats three helpers", cutId: "calm-ops-12/b", start: 1104, length: 52, frame: "4:5", lens: "claim", summary: "Why a task with three names on it has no owner, with the bakery's oven repair as the example." },
      { ref: "small", name: "Start with the list you already keep", cutId: "calm-ops-11/c", start: 265, length: 44, frame: "16:9", lens: "how-to", summary: "Turning the notebook by the till into the first useful table, in one afternoon." },
    ],
    mentions: [
      { name: "Larkmoor Studio", kind: "Organization", urn: "urn:li:organization:999000000000001" },
      { name: "Pellwick Bakery", kind: "Organization", urn: "urn:li:organization:999000000000002" },
    ],
    posts: [
      // Published (sample numbers).
      { title: "Your dashboard is not a system.", text: "Your dashboard is not a system.\n\nA system tells someone what to do next. A dashboard tells you how it went.\n\nBefore you build another chart, write down the decision it should change. If there isn't one, you just saved an afternoon.", state: "published", at: weekdaySlot(now, -2), metrics: { impressions: 8420, reactions: 164, comments: 31, reach: 6910, engagementRate: 0.041 }, image: "dashboard.png" },
      { title: "We archived 60 finished projects on a Friday.", text: "We archived 60 finished projects on a Friday.\n\nOn Monday the team said the board felt faster. It was the same board.\n\nOld work makes new work look late. Clear it out once a month.", state: "published", at: weekdaySlot(now, -4), signal: "archive", metrics: { impressions: 12760, reactions: 287, comments: 54, reach: 10480, engagementRate: 0.052 } },
      { title: "Stop asking for updates.", text: "Stop asking for updates.\n\nAsk for the next step and a name. You get the update for free, and something moves.", state: "published", at: weekdaySlot(now, -6), metrics: { impressions: 5310, reactions: 98, comments: 17, reach: 4460, engagementRate: 0.034 } },
      { title: "The best automation I built this year deletes things.", text: "The best automation I built this year deletes things.\n\nEvery Friday it lists the tasks nobody has touched in 30 days and asks one question: still true?\n\nHalf of them go.", state: "published", at: weekdaySlot(now, -8), metrics: { impressions: 9870, reactions: 201, comments: 42, reach: 8020, engagementRate: 0.047 } },
      // Queued: the next weekday is taken, the one after is the open slot "Next slot" fills.
      { title: "Tasks owned by a department wait longer.", text: "Tasks owned by a department wait longer.\n\nWe compared two months of our own work. Assigned to “Marketing”: nine days until the first step. Assigned to a person: two.\n\nPick a name. They can always pass it on.", state: "queued", at: weekdaySlot(now, 1), mode: "Next slot", signal: "names" },
      { title: "A meeting that reads a list aloud is a list.", text: "A meeting that reads a list aloud is a list.\n\nKeep the meeting for the two items where people disagree. Everyone can read the rest.", state: "queued", at: weekdaySlot(now, 3), mode: "Next slot", image: "meeting.png" },
      { title: "Three columns are enough to start.", text: "Three columns are enough to start.\n\nWhat is it, who has it, when is it due. Add a fourth when someone asks a question the three can't answer.", state: "queued", at: weekdaySlot(now, 5), mode: "Next slot" },
      // Drafts.
      { title: "I sent a twelve-page proposal and heard nothing.", text: "I sent a twelve-page proposal and heard nothing.\n\nThen I showed a rough version on a call. Five minutes, no slides.\n\n", state: "draft", signal: "demo" },
      { title: "Nobody reads your process document.", text: "Nobody reads your process document. They ask the person who wrote it, which means the document is finished and the process still lives in one head.", state: "draft" },
    ],
  }
}

/** Dates as Notion shows them for a signal captured some days ago. */
export const dayBefore = (now: Date, days: number) => {
  const d = addDays(zonedParts(now.toISOString(), TZ), -days)
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`
}
