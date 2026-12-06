import type { Batch, BatchState, RowIO } from "./changes.ts"
import type { Status, Task } from "./schedule.ts"

/** What the screens show. Notion and the in-memory preview both produce this. */
export type Loaded<T> = { status: "loading" } | { status: "error"; message: string } | ({ status: "ready" } & T)
export type TasksData = Loaded<{ tasks: Task[]; undated: { id: string; title: string }[]; incomplete: boolean }>
export type BatchesData = Loaded<{ batches: Batch[] }>

export type OpenRow = { openRow(id: string): Promise<void> }
export type SlipIO = RowIO & OpenRow & {
  createBatch(batch: Omit<Batch, "id" | "loggedAt">): Promise<string>
  setBatchState(id: string, state: BatchState): Promise<void>
}
export type StatusIO = OpenRow & {
  /** Writes only if the row still says `from`. Throws otherwise. */
  setStatus(id: string, from: Status, to: Status): Promise<void>
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
