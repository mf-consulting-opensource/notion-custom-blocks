import { METRICS } from "./metrics.ts"
import { contractVariables, fillVariables, formatDate, includedClauses, invoiceTotals, quantityText, type ContractModel, type DocumentModel, type InvoiceModel, type Party } from "./model.ts"
import { formatHundredths, formatMoney, lineAmount } from "./money.ts"

// Turns a document model into positioned drawing operations on A4 pages (points, origin top left).
// The SVG preview and the PDF writer both paint these operations, so they can't disagree.

export const PAGE = { width: 595.28, height: 841.89 }
const M = 50
const RIGHT = PAGE.width - M
const WIDTH = RIGHT - M
const BOTTOM = PAGE.height - 66

export type FontKey = keyof typeof METRICS
export type Op =
  | { t: "text"; x: number; y: number; text: string; font: FontKey; size: number; color: string; id?: string }
  | { t: "rect"; x: number; y: number; w: number; h: number; color: string }
export type Page = { ops: Op[] }

export const INK = "#16213a"
export const MUTED = "#5a6479"
export const RULE = "#c9d0dc"
export const BLUE = "#2743c9"
export const WASH = "#eef1fb"
export const RED = "#c2361f"

/** Characters the bundled fonts can't draw become "?", in the preview as well as in the PDF. */
export function printable(text: string, font: FontKey): string {
  let out = ""
  for (const ch of text.replace(/[\t  ]/g, " ")) out += METRICS[font][ch.codePointAt(0)!] === undefined ? "?" : ch
  return out
}

export function textWidth(text: string, font: FontKey, size: number): number {
  let w = 0
  for (const ch of text) w += METRICS[font][ch.codePointAt(0)!] ?? METRICS[font][63]!
  return (w * size) / 1000
}

/** The largest size up to `size` at which the text fits the width. Long figures shrink instead of colliding. */
const fit = (text: string, font: FontKey, size: number, max: number): number =>
  Math.min(size, (size * max) / textWidth(printable(text, font), font, size))

export function wrap(raw: string, font: FontKey, size: number, max: number): string[] {
  const lines: string[] = []
  for (const para of raw.split(/\r?\n/)) {
    let line = ""
    for (let word of printable(para, font).split(/ +/)) {
      const next = line ? `${line} ${word}` : word
      if (textWidth(next, font, size) <= max) { line = next; continue }
      if (line) lines.push(line)
      while (textWidth(word, font, size) > max) {
        let n = word.length - 1
        while (n > 1 && textWidth(word.slice(0, n), font, size) > max) n--
        lines.push(word.slice(0, n))
        word = word.slice(n)
      }
      line = word
    }
    lines.push(line)
  }
  return lines
}

class Sheet {
  pages: Page[] = [{ ops: [] }]
  y = M
  private onBreak: () => void = () => {}
  get ops(): Op[] { return this.pages[this.pages.length - 1]!.ops }
  text(text: string, x: number, y: number, font: FontKey, size: number, color = INK, opts: { right?: boolean; id?: string } = {}) {
    const t = printable(text, font)
    this.ops.push({ t: "text", x: opts.right ? x - textWidth(t, font, size) : x, y, text: t, font, size, color, ...(opts.id ? { id: opts.id } : {}) })
  }
  rect(x: number, y: number, w: number, h: number, color: string) { this.ops.push({ t: "rect", x, y, w, h, color }) }
  para(text: string, x: number, max: number, font: FontKey, size: number, lead: number, color = INK, keepWithNext = 0) {
    for (const line of wrap(text, font, size, max)) {
      this.room(lead + keepWithNext)
      this.text(line, x, this.y + size, font, size, color)
      this.y += lead
    }
  }
  /** Starts a new page when `h` points don't fit. Returns true if it did. */
  room(h: number): boolean {
    if (this.y + h <= BOTTOM) return false
    this.pages.push({ ops: [] })
    this.y = M + 4
    this.onBreak()
    return true
  }
  whenBreaking(fn: () => void) { this.onBreak = fn }
}

export function layout(m: DocumentModel): Page[] {
  const s = new Sheet()
  if (m.kind === "invoice") invoice(s, m)
  else contract(s, m)
  s.pages.forEach((page, i) => {
    const y = PAGE.height - 36
    const right = `${m.number || "No number"}, page ${i + 1} of ${s.pages.length}`
    page.ops.push(
      { t: "rect", x: M, y: y - 18, w: WIDTH, h: 0.75, color: RULE },
      { t: "text", x: RIGHT - textWidth(printable(right, "sans"), "sans", 9.5), y, text: printable(right, "sans"), font: "sans", size: 9.5, color: MUTED },
    )
  })
  return s.pages
}

function parties(s: Sheet, left: [string, Party], right: [string, Party]) {
  const top = s.y
  const colW = WIDTH / 2 - 16
  let bottom = top
  for (const [x, [label, p]] of [[M, left], [M + WIDTH / 2 + 16, right]] as const) {
    let y = top
    s.text(label, x, y + 10, "sans", 12, MUTED)
    y += 20
    for (const line of wrap(p.name || "Name not set", "bold", 14, colW)) { s.text(line, x, y + 12, "bold", 14); y += 18 }
    for (const line of p.address ? wrap(p.address, "sans", 12, colW) : []) { s.text(line, x, y + 11, "sans", 12, MUTED); y += 16 }
    bottom = Math.max(bottom, y)
  }
  s.y = bottom
}

function invoice(s: Sheet, m: InvoiceModel) {
  const money = (c: number) => formatMoney(c, m.currency)
  const sums = invoiceTotals(m)

  s.rect(0, 0, PAGE.width, 9, BLUE)
  s.text("Invoice", M - 2, 92, "display", 50, INK)
  s.text(m.number || "No number", RIGHT, 70, "bold", 14, INK, { right: true })
  s.text(`Issued ${formatDate(m.issueDate)}`, RIGHT, 88, "sans", 12, MUTED, { right: true })
  s.y = 128
  parties(s, ["From", m.provider], ["Billed to", m.client])
  s.y += 26

  const col = { qty: M + 318, price: M + 402, amount: RIGHT - 10 }
  const head = () => {
    s.rect(M, s.y, WIDTH, 25, INK)
    const y = s.y + 16.5
    s.text("Item", M + 10, y, "bold", 11.5, "#ffffff")
    s.text("Quantity", col.qty, y, "bold", 11.5, "#ffffff", { right: true })
    s.text("Unit price", col.price, y, "bold", 11.5, "#ffffff", { right: true })
    s.text("Amount", col.amount, y, "bold", 11.5, "#ffffff", { right: true })
    s.y += 25
  }
  head()
  s.whenBreaking(head)
  for (const l of m.lines) {
    const name = wrap(l.item || "Untitled item", "sans", 13, 222)
    const h = name.length * 16 + 16
    s.room(h)
    name.forEach((line, i) => s.text(line, M + 10, s.y + 20 + i * 16, "sans", 13))
    const y = s.y + 20
    const cell = (text: string, x: number, font: FontKey, id: string) =>
      s.text(text, x, y, font, fit(text, font, 13, 78), INK, { right: true, id: `${id}:${l.id}` })
    cell(quantityText(l), col.qty, "sans", "qty")
    cell(money(l.price), col.price, "sans", "price")
    cell(money(lineAmount(l.qty, l.price)), col.amount, "bold", "amount")
    s.y += h
    s.rect(M, s.y - 0.75, WIDTH, 0.75, RULE)
  }
  if (!m.lines.length) { s.text("No items yet", M + 10, s.y + 20, "sans", 12, MUTED); s.y += 32 }

  s.whenBreaking(() => {})
  s.room(136)
  s.y += 14
  const labelX = M + 262
  for (const [id, label, value] of [["net", "Net", sums.net], ["tax", `VAT ${formatHundredths(m.taxBp)}%`, sums.tax]] as const) {
    s.text(label, labelX, s.y + 13, "sans", 13, MUTED)
    s.text(money(value), col.amount, s.y + 13, "sans", 13, INK, { right: true, id })
    s.y += 21
  }
  s.y += 6
  s.rect(labelX - 14, s.y, RIGHT - labelX + 14, 50, WASH)
  s.rect(labelX - 14, s.y, 3, 50, BLUE)
  s.text("Total due", labelX, s.y + 31, "bold", 13)
  const total = money(sums.total)
  s.text(total, col.amount, s.y + 34, "display", fit(total, "display", 25, 148), BLUE, { right: true, id: "total" })
  s.y += 74

  s.room(60)
  s.text("Payment", M, s.y + 12, "bold", 13)
  s.text(`Due by ${formatDate(m.dueDate)}`, M + 64, s.y + 12, "sans", 13, INK)
  s.y += 22
  if (m.terms) s.para(m.terms, M, WIDTH, "sans", 12, 17, MUTED)
}

function contract(s: Sheet, m: ContractModel) {
  const vars = contractVariables(m)
  s.rect(0, 0, PAGE.width, 30, RED)
  s.text("Agreement", M, 20, "bold", 12, "#ffffff")
  s.text(m.number || "No number", RIGHT, 20, "sans", 11, "#ffffff", { right: true })
  s.y = 54
  for (const line of wrap(m.title || "Untitled agreement", "display", 31, WIDTH)) { s.text(line, M - 1, s.y + 30, "display", 31); s.y += 36 }
  s.y += 8
  s.text(`Dated ${formatDate(m.issueDate)}`, M, s.y + 11, "sans", 12, MUTED)
  s.y += 32
  parties(s, ["Provider", m.provider], ["Client", m.client])
  s.y += 20

  const facts: [string, string, string][] = [
    ["Fee", vars.fee, "fee"],
    ["Term", `${vars.start_date} to ${vars.end_date}`, "term"],
    ["Notice", `${vars.notice_days} days`, "notice"],
  ]
  s.rect(M, s.y, WIDTH, 52, WASH)
  const xs = [M + 14, M + 138, M + 412]
  facts.forEach(([label, value, id], i) => {
    s.text(label, xs[i]!, s.y + 19, "sans", 12, MUTED)
    s.text(value, xs[i]!, s.y + 38, "bold", fit(value, "bold", 13, [116, 258, 70][i]!), INK, { id })
  })
  s.y += 74

  includedClauses(m).forEach((c, i) => {
    // Keep a heading together with its first two lines.
    s.room(22 + 34)
    s.text(`${i + 1}`, M, s.y + 13, "bold", 13, RED)
    for (const line of wrap(c.title || "Untitled clause", "bold", 13, WIDTH - 26)) { s.text(line, M + 26, s.y + 13, "bold", 13); s.y += 19 }
    s.y += 2
    s.para(fillVariables(c.text, vars), M + 26, WIDTH - 26, "serif", 12.8, 18)
    s.y += 13
  })
}
