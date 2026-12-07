import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import { createPage, NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { plainRow, toValue, type Plain, type SourceKey } from "../../../src/shared/schema.ts"
import type { Result, Rows, Store } from "./store.ts"

const source = (key: SourceKey) => NotionDataSource.fromKey(key)
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message })

// The host caps a query at 999 rows. `more` tells the interface that a total would be incomplete.
const LIMIT = 999

function toRows(key: SourceKey, result: ReturnType<typeof useQuerySubscription>): Rows {
  const { items, hasMore } = result
  if (result.status === "loading" && !items.length) return { status: "loading" }
  if (result.status === "error") return { status: "error", message: result.error.message }
  return {
    status: "ready",
    more: hasMore,
    rows: items.filter(({ data }) => !data.isArchived && !data.inTrash).map(({ page, data }) =>
      plainRow(key, page.target.pageId, (k) => data.getPropertyByKey(k)),
    ),
  }
}

const input = (key: SourceKey, values: Record<string, Plain>) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, toValue(key, k, v)]))

export const notionStore: Store = {
  useDocuments: () => toRows("documents", useQuerySubscription(source("documents").createQuery({ sorts: [{ key: "number", direction: "ascending" }] }), { limit: LIMIT })),
  useParts: (key, documentId) => toRows(key, useQuerySubscription(
    source(key).createQuery({ filter: { key: "document", relation: { contains: documentId } }, sorts: [{ key: "position", direction: "ascending" }] }),
    { limit: LIMIT },
  )),
  async update(key, id, values): Promise<Result> {
    const r = await source(key).page(id).updateByKey({ properties: input(key, values) })
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async create(key, values) {
    const r = await createPage({ parent: { type: "data_source_key", dataSourceKey: key }, properties: input(key, values) })
    if (r.status !== "success") return fail(r.error.message)
    return { ok: true, value: r.page.target.pageId }
  },
  async remove(key, id) {
    const r = await source(key).page(id).archive()
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async openRow(id) {
    const r = await openPage(NotionPage.fromId(id), { mode: "side_peek" })
    return r.status === "success" ? { ok: true, value: undefined } : fail(r.error.message)
  },
  async openPdf(id) {
    // Hosted file links are signed and expire, so take a fresh one for every click.
    const r = await source("documents").page(id).get()
    if (r.status !== "success") return fail(r.error.message)
    const pdf = r.data.getPropertyByKey("pdf")
    const file = pdf?.type === "files" ? pdf.files?.at(-1) : undefined
    if (pdf?.restricted || file?.type === "unavailable") return fail("The attached PDF is unavailable.")
    if (!file) return fail("The row has no PDF attached.")
    const opened = await openExternalUrl(file.type === "file" ? file.file.url : file.external.url)
    if (opened.status === "success" || opened.error.code === "user_decline") return { ok: true, value: undefined }
    // The link can be too long for the host's link dialog. The row itself always has the file.
    return this.openRow(id)
  },
}
