// A task as this view sees it. Reading and the Today rule match the Today block; the only change it writes is Energy.
import type { NotionRichTextItem } from "@notionhq/custom-blocks"
import type { NotionPageData, NotionPagePropertyWrites } from "@notionhq/custom-blocks/pages"
import { readDateTime } from "./dates.ts"
import { LEVELS, type Level } from "./day.ts"
import type { Session, SessionState } from "./session.ts"

export type Status = "Not started" | "In progress" | "Done"
export type Task = {
  key: string
  title: string
  area: string | null
  note: string
  order: number
  status: Status
  energy: Level | null
  focusedMinutes: number
  completed: { day: string; time: string | null } | null
  session: Session | null
}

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
  const completed = p("completedAt")
  const start = completed?.type === "date" ? completed.date?.start : undefined
  const state = select("sessionState") as SessionState | null
  const minutes = num("sessionMinutes")
  const startedMs = num("sessionStartedMs")
  const valid = state !== null && minutes !== null && minutes > 0 && (state !== "Running" || startedMs !== null)
  return {
    key: pageId,
    title: (title?.type === "title" ? plain(title.title) : "") || "Untitled",
    area: select("area"),
    note: note?.type === "rich_text" ? plain(note.richText) : "",
    order: num("order") ?? Number.MAX_SAFE_INTEGER,
    status: (select("status") as Status | null) ?? "Not started",
    energy: LEVELS.find((l) => l === select("energy")) ?? null,
    focusedMinutes: num("focusedMinutes") ?? 0,
    completed: start ? readDateTime(start) : null,
    session: valid ? { state, minutes, seconds: num("sessionSeconds") ?? 0, startedMs: state === "Running" ? startedMs : null } : null,
  }
}

export const energyInput = (energy: Level | null) => ({
  energy: { type: "select", select: energy && { name: energy } },
} satisfies NotionPagePropertyWrites)

/** Open tasks planned for today or earlier, and what was finished today. */
export function isOnToday(t: Task, today: string): boolean {
  return t.status !== "Done" || t.completed?.day === today
}
