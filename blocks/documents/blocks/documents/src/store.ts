import { createContext, useContext } from "react"
import type { Plain, SourceKey } from "../../../src/shared/schema.ts"
import type { Row } from "./draft.ts"

export type Rows = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; rows: Row[]; more: boolean }
export type Result<T = void> = { ok: true; value: T } | { ok: false; message: string }

/** Where rows come from. Notion in the block, memory in the design harness. */
export type Store = {
  useDocuments(): Rows
  useParts(source: "lines" | "clauses", documentId: string): Rows
  update(source: SourceKey, id: string, values: Record<string, Plain>): Promise<Result>
  create(source: SourceKey, values: Record<string, Plain>): Promise<Result<string>>
  remove(source: SourceKey, id: string): Promise<Result>
  openRow(id: string): Promise<Result>
  openPdf(id: string): Promise<Result>
}

const Context = createContext<Store | null>(null)
export const StoreProvider = Context.Provider
export function useStore(): Store {
  const store = useContext(Context)
  if (!store) throw new Error("StoreProvider is missing")
  return store
}
