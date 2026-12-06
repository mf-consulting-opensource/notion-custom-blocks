import { formatHundredths, formatMoney, toHundredths, totals, type Totals } from "./money.ts"

// The document model. The preview and the PDF are both drawn from this and nothing else.

export type Party = { name: string; address: string }
export type InvoiceLine = { id: string; item: string; qty: number; unit: string; price: number }
export type Clause = { id: string; title: string; text: string; included: boolean }

export type InvoiceModel = {
  kind: "invoice"
  number: string
  provider: Party
  client: Party
  currency: string
  issueDate: string
  dueDate: string
  lines: InvoiceLine[]
  taxBp: number
  terms: string
}
export type ContractModel = {
  kind: "contract"
  number: string
  title: string
  provider: Party
  client: Party
  currency: string
  issueDate: string
  startDate: string
  endDate: string
  fee: number
  paymentDays: number
  noticeDays: number
  place: string
  clauses: Clause[]
}
export type DocumentModel = InvoiceModel | ContractModel

// Plain rows: what a Notion row looks like once the property envelopes are off.
export type DocRow = {
  id: string
  title: string
  type: string
  number: string
  provider: string
  providerAddress: string
  client: string
  clientAddress: string
  currency: string
  issueDate: string
  dueDate: string
  startDate: string
  endDate: string
  taxRate: number | null
  fee: number | null
  paymentDays: number | null
  noticeDays: number | null
  place: string
  terms: string
}
export type LineRow = { id: string; item: string; position: number | null; quantity: number | null; unit: string; unitPrice: number | null }
export type ClauseRow = { id: string; title: string; position: number | null; included: boolean; text: string }

const byPosition = <T extends { id: string; position: number | null }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.id.localeCompare(b.id))

export function buildModel(doc: DocRow, lines: LineRow[], clauses: ClauseRow[]): DocumentModel {
  const provider = { name: doc.provider, address: doc.providerAddress }
  const client = { name: doc.client, address: doc.clientAddress }
  const currency = doc.currency || "EUR"
  if (doc.type === "Contract") {
    return {
      kind: "contract", number: doc.number, title: doc.title, provider, client, currency,
      issueDate: doc.issueDate, startDate: doc.startDate, endDate: doc.endDate,
      fee: toHundredths(doc.fee) ?? 0, paymentDays: doc.paymentDays ?? 0, noticeDays: doc.noticeDays ?? 0,
      place: doc.place,
      clauses: byPosition(clauses).map((c) => ({ id: c.id, title: c.title, text: c.text, included: c.included })),
    }
  }
  return {
    kind: "invoice", number: doc.number, provider, client, currency,
    issueDate: doc.issueDate, dueDate: doc.dueDate,
    taxBp: toHundredths(doc.taxRate) ?? 0, terms: doc.terms,
    lines: byPosition(lines).map((l) => ({
      id: l.id, item: l.item, unit: l.unit, qty: toHundredths(l.quantity) ?? 0, price: toHundredths(l.unitPrice) ?? 0,
    })),
  }
}

export const invoiceTotals = (m: InvoiceModel): Totals => totals(m.lines, m.taxBp)

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
/** "2026-12-03" → "3 December 2026". Works on the calendar date itself, so no time zone is involved. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  const month = m && MONTHS[Number(m[2]) - 1]
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : "not set"
}

export const VARIABLES = ["provider", "client", "start_date", "end_date", "fee", "payment_days", "notice_days", "place"] as const

export function contractVariables(m: ContractModel): Record<(typeof VARIABLES)[number], string> {
  return {
    provider: m.provider.name || "the provider",
    client: m.client.name || "the client",
    start_date: formatDate(m.startDate),
    end_date: formatDate(m.endDate),
    fee: formatMoney(m.fee, m.currency),
    payment_days: String(m.paymentDays),
    notice_days: String(m.noticeDays),
    place: m.place || "not set",
  }
}

/** Fills {{variables}}. An unknown one stays visible as typed, so a typo shows up in the preview. */
export function fillVariables(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => (Object.hasOwn(vars, key) ? vars[key]! : whole))
}

export const includedClauses = (m: ContractModel): Clause[] => m.clauses.filter((c) => c.included)

export const quantityText = (l: InvoiceLine): string => `${formatHundredths(l.qty)}${l.unit ? ` ${l.unit}` : ""}`

/** Short content hash of everything that is printed. Says whether a PDF still matches the draft. */
export function fingerprint(m: DocumentModel): string {
  const printed = m.kind === "contract"
    ? { ...m, clauses: includedClauses(m).map((c) => [c.title, c.text]) }
    : { ...m, lines: m.lines.map((l) => [l.item, l.qty, l.unit, l.price]) }
  const s = JSON.stringify(printed)
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0")
}

export const pdfFileName = (m: DocumentModel): string =>
  `${(m.number || m.kind).replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`
