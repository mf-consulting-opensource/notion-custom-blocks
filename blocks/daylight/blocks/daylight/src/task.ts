// Copied from the Today block (same rows, same rules); Daylight adds only `day`, read-only.
// A task as the block sees it, and every change it can make. Each change is a plain
// patch with absolute values, so retrying one that may already have landed is harmless.
import type { NotionRichTextItem } from "@notionhq/custom-blocks"
import type { NotionPageData, NotionPagePropertyWrites } from "@notionhq/custom-blocks/pages"
import { berlinDateTime, berlinDay, berlinTime, readDateTime, ZONE } from "./dates.ts"
import { bankedMinutes, pause, resume, settle, start, type Session, type SessionState } from "./session.ts"

export type Status = "Not started" | "In progress" | "Done"
export type Task = {
  key: string
  title: string
  area: string | null
  note: string
  order: number
  /** Planned day, YYYY-MM-DD. Daylight reads it for This week; it never writes it. */
  day: string | null
  status: Status
  focusedMinutes: number
  completed: { day: string; time: string | null } | null
  session: Session | null
}
export type Patch = Partial<Pick<Task, "status" | "focusedMinutes" | "completed" | "session">>

const plain = (items: NotionRichTextItem[] | null) => items?.map((t) => t.plainText ?? "").join("") ?? ""

export function fromPage(pageId: string, data: Pick<NotionPageData, "getPropertyByKey">): Task {
  const p = (key: string) => data.getPropertyByKey(key)
  const num = (key: string) => {
    const v = p(key)
    return v?.type === "number" ? v.number : null
  }
  const select = (key: string) => {
    const v = p(key)
    return v?.type === "select" ? (v.select?.name ?? null) : v?.type === "status" ? (v.status?.name ?? null) : null
  }
  const title = p("title")
  const note = p("note")
  const planned = p("day")
  const completed = p("completedAt")
  const start = completed?.type === "date" ? completed.date?.start : undefined
  const state = select("sessionState") as SessionState | null
  const minutes = num("sessionMinutes")
  const startedMs = num("sessionStartedMs")
  // A half-filled session (someone edited the row) is treated as no session rather than a wrong time.
  const valid = state !== null && minutes !== null && minutes > 0 && (state !== "Running" || startedMs !== null)
  return {
    key: pageId,
    title: (title?.type === "title" ? plain(title.title) : "") || "Untitled",
    area: select("area"),
    note: note?.type === "rich_text" ? plain(note.richText) : "",
    order: num("order") ?? Number.MAX_SAFE_INTEGER,
    day: planned?.type === "date" && planned.date?.start ? planned.date.start.slice(0, 10) : null,
    status: (select("status") as Status | null) ?? "Not started",
    focusedMinutes: num("focusedMinutes") ?? 0,
    completed: start ? readDateTime(start) : null,
    session: valid ? { state, minutes, seconds: num("sessionSeconds") ?? 0, startedMs: state === "Running" ? startedMs : null } : null,
  }
}

export const changes = {
  start: (t: Task, minutes: number, now: number): Patch => ({
    status: "In progress",
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    session: start(minutes, now),
  }),
  pause: (t: Task, now: number): Patch => ({ session: t.session && pause(t.session, now) }),
  resume: (t: Task, now: number): Patch => ({ session: t.session && resume(t.session, now) }),
  settle: (t: Task, now: number): Patch => ({ session: t.session && settle(t.session, now) }),
  /** Keep the minutes, drop the session, stay on the task. */
  endSession: (t: Task, now: number): Patch => ({
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    session: null,
  }),
  complete: (t: Task, now: number): Patch => ({
    status: "Done",
    focusedMinutes: bankedMinutes(t.focusedMinutes, t.session, now),
    completed: { day: berlinDay(new Date(now)), time: berlinTime(new Date(now)) },
    session: null,
  }),
  reopen: (_t: Task): Patch => ({ status: "Not started", completed: null }),
}

export function toProperties(patch: Patch): NotionPagePropertyWrites {
  const out: NotionPagePropertyWrites = {}
  if (patch.status) out.status = { type: "status", status: { name: patch.status } }
  if (patch.focusedMinutes !== undefined) out.focusedMinutes = { type: "number", number: patch.focusedMinutes }
  if (patch.completed !== undefined) {
    out.completedAt = {
      type: "date",
      date: patch.completed && { start: `${patch.completed.day}T${patch.completed.time}:00`, timeZone: ZONE },
    }
  }
  if (patch.session !== undefined) {
    const s = patch.session
    out.sessionState = { type: "select", select: s && { name: s.state } }
    out.sessionMinutes = { type: "number", number: s && s.minutes }
    out.sessionSeconds = { type: "number", number: s && s.seconds }
    out.sessionStartedMs = { type: "number", number: s && s.startedMs }
    out.sessionStartedAt = { type: "date", date: s?.startedMs ? berlinDateTime(new Date(s.startedMs)) : null }
  }
  return out
}

/** True once a row read from Notion already carries everything in the patch. */
export function reflects(row: Task, patch: Patch): boolean {
  return (Object.keys(patch) as (keyof Patch)[]).every((k) => JSON.stringify(row[k]) === JSON.stringify(patch[k]))
}

/** What "Today" means: anything open that was planned for today or earlier, and what was finished today. */
export function isOnToday(t: Task, today: string): boolean {
  return t.status !== "Done" || t.completed?.day === today
}
