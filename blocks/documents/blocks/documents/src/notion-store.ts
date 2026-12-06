import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { plainRow, toValue, type Plain, type SourceKey } from "../../../src/shared/schema.ts"
import type { Result, Rows, Store } from "./store.ts"

const source = (key: SourceKey) => NotionDataSource.fromKey(key)
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message })

// The host caps a query at 999 rows. `more` tells the interface that a total would be incomplete.
const LIMIT = 999

// References from a query keep their source binding, which updateByKey needs.
const pages = new Map<string, NotionPage>()
const ref = (id: string) => pages.get(id) ?? NotionPage.fromKey(id)

function toRows(key: SourceKey, result: ReturnType<typeof useQuerySubscription>): Rows {
  if (result.status === "loading") return { status: "loading" }
  if (result.status === "error") return { status: "error", message: result.error.message }
  const { items, isLoading, error, hasMore } = result.value
  if (error && !items.length) return { status: "error", message: error.message }
  if (isLoading && !items.length) return { status: "loading" }
  return {
    status: "ready",
    more: hasMore,
    rows: items.filter(({ data }) => !data.isArchived && !data.inTrash).map(({ page, data }: { page: NotionPage; data: NotionPageData }) => {
      pages.set(page.getKey(), page)
      return plainRow(key, page.getKey(), (k) => data.getPropertyByKey(k))
    }),
  }
}

type Input = Parameters<NotionPage["updateByKey"]>[0]["properties"]
const input = (key: SourceKey, values: Record<string, Plain>) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, toValue(key, k, v)])) as unknown as NonNullable<Input>

export const notionStore: Store = {
  useDocuments: () => toRows("documents", useQuerySubscription(source("documents").createQuery({ sorts: [{ key: "number", direction: "ascending" }] }), { limit: LIMIT })),
  useParts: (key, documentId) => toRows(key, useQuerySubscription(
    source(key).createQuery({ filter: { key: "document", relation: { contains: documentId } }, sorts: [{ key: "position", direction: "ascending" }] }),
    { limit: LIMIT },
  )),
  async update(key, id, values): Promise<Result> {
    const r = await ref(id).updateByKey({ properties: input(key, values) })
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async create(key, values) {
    const r = await createPage({ parent: { type: "data_source_key", dataSourceKey: key }, properties: input(key, values) })
    if (r.status !== "success") return fail(r.error.message)
    pages.set(r.page.getKey(), r.page)
    return { ok: true, value: r.page.getKey() }
  },
  async remove(_key, id) {
    const r = await ref(id).archive()
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async openRow(id) {
    const r = await openPage(id, { mode: "side_peek" })
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async openPdf(id) {
    // Hosted file links are signed and expire, so take a fresh one for every click.
    const r = await ref(id).get()
    if (r.status !== "success") return fail(r.error.message)
    const pdf = r.page.getPropertyByKey("pdf")
    const file = pdf?.type === "files" ? pdf.files.at(-1) : undefined
    if (file?.type !== "file") return fail("The row has no PDF attached.")
    const opened = await openExternalUrl(file.file.url)
    if (opened.status === "success" || opened.error.code === "user_decline") return { ok: true, value: undefined }
    // The link can be too long for the host's link dialog. The row itself always has the file.
    return this.openRow(id)
  },
}
