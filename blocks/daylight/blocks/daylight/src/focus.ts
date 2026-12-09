// The one task that matters most today. One row per Berlin day in the Focus database, found by its day key,
// so choosing again updates that row instead of adding a second one.
import type { NotionPageData, NotionPagePropertyWrites } from "@notionhq/custom-blocks/pages"
import { berlinDateTime } from "./dates.ts"
import type { Task } from "./task.ts"

export type Focus = { page: string | null; day: string; task: string | null; title: string; setAt: string | null }

const plain = (items: { plainText?: string }[] | null | undefined) => items?.map((t) => t.plainText ?? "").join("") ?? ""

export function focusFromPage(pageId: string, data: Pick<NotionPageData, "getPropertyByKey">): Focus | null {
  const key = data.getPropertyByKey("dayKey")
  const day = key?.type === "rich_text" ? plain(key.richText).trim() : ""
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null
  const title = data.getPropertyByKey("title")
  const task = data.getPropertyByKey("task")
  const setAt = data.getPropertyByKey("setAt")
  return {
    page: pageId,
    day,
    task: task?.type === "relation" ? (task.relation?.[0]?.id ?? null) : null,
    title: title?.type === "title" ? plain(title.title) : "",
    setAt: setAt?.type === "date" ? (setAt.date?.start ?? null) : null,
  }
}

export function focusProperties(day: string, task: Pick<Task, "key" | "title">, now: Date): NotionPagePropertyWrites {
  return {
    title: { type: "title", title: [{ plainText: task.title }] },
    day: { type: "date", date: { start: day } },
    dayKey: { type: "rich_text", richText: [{ plainText: day }] },
    task: { type: "relation", relation: [{ id: task.key }] },
    setAt: { type: "date", date: berlinDateTime(now) },
  }
}

/** Today's row; if a retry ever made two, the latest choice wins. */
export function focusFor(rows: Focus[], day: string): Focus | null {
  const mine = rows.filter((r) => r.day === day)
  mine.sort((a, b) => (b.setAt ?? "").localeCompare(a.setAt ?? ""))
  return mine[0] ?? null
}

export type FocusView =
  | { kind: "none"; suggestions: Task[] }
  | { kind: "open"; task: Task }
  | { kind: "done"; task: Task; next: Task[] }
  /** The task is no longer in the list (deleted, moved to another day): keep the words, drop the actions. */
  | { kind: "gone"; title: string }

const sameId = (a: string, b: string) => a.replace(/-/g, "") === b.replace(/-/g, "")

/** How the focus line reads, given today's row and the tasks on screen. */
export function focusView(focus: Focus | null, todayTasks: Task[]): FocusView {
  const open = todayTasks.filter((t) => t.status !== "Done")
  if (!focus) return { kind: "none", suggestions: open.slice(0, 3) }
  const task = focus.task ? todayTasks.find((t) => sameId(t.key, focus.task!)) : undefined
  if (!task) return { kind: "gone", title: focus.title }
  if (task.status === "Done") return { kind: "done", task, next: open.slice(0, 3) }
  return { kind: "open", task }
}
