import type { NotionPagePropertyWrite } from "@notionhq/custom-blocks/pages"

// The three databases: one declaration for the block manifest, the setup script and the exporter.
// To reuse your own databases, change the property names here (the keys on the left stay as they are).

export const SOURCES = {
  documents: {
    name: "Documents",
    description: "One row per invoice or contract, with its exported PDF",
    icon: { type: "emoji", emoji: "📄" },
    properties: {
      title: { name: "Title", type: "title" },
      type: { name: "Type", type: "select" },
      number: { name: "Number", type: "rich_text" },
      client: { name: "Client", type: "rich_text" },
      net: { name: "Net", type: "number" },
      tax: { name: "VAT", type: "number" },
      total: { name: "Total", type: "number" },
      pdf: { name: "PDF", type: "files" },
      pdfStatus: { name: "PDF status", type: "select" },
      issueDate: { name: "Issue date", type: "date" },
      dueDate: { name: "Due date", type: "date" },
      startDate: { name: "Start date", type: "date" },
      endDate: { name: "End date", type: "date" },
      currency: { name: "Currency", type: "select" },
      taxRate: { name: "VAT rate", type: "number" },
      fee: { name: "Fee", type: "number" },
      paymentDays: { name: "Payment days", type: "number" },
      noticeDays: { name: "Notice days", type: "number" },
      place: { name: "Place", type: "rich_text" },
      terms: { name: "Terms", type: "rich_text" },
      clientAddress: { name: "Client address", type: "rich_text" },
      provider: { name: "Provider", type: "rich_text" },
      providerAddress: { name: "Provider address", type: "rich_text" },
      pdfRequest: { name: "PDF request", type: "rich_text" },
      pdfVersion: { name: "PDF version", type: "rich_text" },
      pdfNote: { name: "PDF note", type: "rich_text" },
    },
  },
  lines: {
    name: "Line items",
    description: "The priced lines of each invoice",
    icon: { type: "emoji", emoji: "🧾" },
    properties: {
      item: { name: "Item", type: "title" },
      document: { name: "Document", type: "relation" },
      position: { name: "Position", type: "number" },
      quantity: { name: "Quantity", type: "number" },
      unit: { name: "Unit", type: "rich_text" },
      unitPrice: { name: "Unit price", type: "number" },
      amount: { name: "Amount", type: "number" },
    },
  },
  clauses: {
    name: "Clauses",
    description: "The clauses of each contract",
    icon: { type: "emoji", emoji: "📑" },
    properties: {
      title: { name: "Clause", type: "title" },
      document: { name: "Document", type: "relation" },
      position: { name: "Position", type: "number" },
      included: { name: "Included", type: "checkbox" },
      text: { name: "Text", type: "rich_text" },
    },
  },
} as const

export type SourceKey = keyof typeof SOURCES

/** "Requested" is set by the block; the exporter moves it on. */
export const PDF_STATUSES = ["Not exported", "Requested", "Building", "Ready", "Failed"] as const
export type PdfStatus = (typeof PDF_STATUSES)[number]

/** Property value as both the public API and the block SDK return it. */
type TextRun = { plainText?: string; plain_text?: string }
type Value = {
  restricted?: boolean
  type?: string
  title?: TextRun[] | null; richText?: TextRun[] | null; rich_text?: TextRun[]
  number?: number | null; checkbox?: boolean; select?: { name?: string } | null
  date?: { start?: string | null } | null; relation?: { id: string }[]
} | null | undefined

export type Plain = string | number | boolean | null

/** Takes the envelope off a property value. Dates come back as YYYY-MM-DD, relations as their first page ID. */
export function plain(v: Value): Plain {
  if (v?.restricted) return null
  switch (v?.type) {
    case "title": return (v.title ?? []).map((t) => t.plainText ?? t.plain_text ?? "").join("")
    case "rich_text": return (v.richText ?? v.rich_text ?? []).map((t) => t.plainText ?? t.plain_text ?? "").join("")
    case "number": return v.number ?? null
    case "checkbox": return v.checkbox ?? false
    case "select": return v.select?.name ?? ""
    case "date": return v.date?.start?.slice(0, 10) ?? ""
    case "relation": return v.relation?.[0]?.id ?? ""
    default: return null
  }
}

const EMPTY: Record<string, Plain> = { number: null, checkbox: false }

/** Reads every declared property of a row into a flat object keyed by our own names. */
export function plainRow(source: SourceKey, id: string, get: (key: string, name: string) => unknown): { id: string } & Record<string, Plain> {
  const out: { id: string } & Record<string, Plain> = { id }
  for (const [key, p] of Object.entries(SOURCES[source].properties)) {
    if (p.type === "files") continue
    out[key] = plain(get(key, p.name) as Value) ?? EMPTY[p.type] ?? (p.type === "number" ? null : "")
  }
  return out
}

/** The reverse of plain(). Long text is split at 2,000 characters for the public API. */
export function toValue(source: SourceKey, key: string, value: Plain): NotionPagePropertyWrite {
  const type = (SOURCES[source].properties as Record<string, { type: string }>)[key]!.type
  switch (type) {
    case "title":
    case "rich_text": {
      const text = String(value ?? "")
      const parts = text.match(/[\s\S]{1,2000}/g) ?? []
      const runs = parts.map((content) => ({ text: { content } }))
      return type === "title" ? { type, title: runs } : { type, richText: runs }
    }
    case "number":
      if (value !== null && typeof value !== "number") throw new Error(`Expected a number for ${key}`)
      return { type, number: value }
    case "checkbox": return { type, checkbox: Boolean(value) }
    case "select": return { type, select: value ? { name: String(value) } : null }
    case "date": return { type, date: value ? { start: String(value) } : null }
    case "relation": return { type, relation: value ? [{ id: String(value) }] : [] }
    default: throw new Error(`can't write ${type}`)
  }
}
