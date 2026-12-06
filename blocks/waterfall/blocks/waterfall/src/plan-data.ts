import type { Batch, BatchState, RowIO } from "./changes.ts"
import type { Task } from "./schedule.ts"

/** What the screens show. Both stores (Notion and the in-memory preview) produce this. */
export type PlanData =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; tasks: Task[]; undated: string[]; batches: Batch[]; incomplete: boolean }

export type PlanIO = RowIO & {
  createBatch(batch: Omit<Batch, "id" | "loggedAt">): Promise<string>
  setBatchState(id: string, state: BatchState): Promise<void>
  openRow(id: string): Promise<void>
}
