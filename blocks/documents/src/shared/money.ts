// Money is integer cents, quantities are integer hundredths, tax rates are basis points.
// Rounding is half away from zero, done in BigInt so nothing passes through a float.

function divRound(n: bigint, d: bigint): number {
  const neg = n < 0n
  const abs = neg ? -n : n
  const q = (abs * 2n + d) / (2n * d)
  return Number(neg ? -q : q)
}

/** Parses "1,234.50", "1234.5" or 1234.5 into an integer at two decimals. Null when it isn't a number. */
export function toHundredths(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  const text = (typeof value === "number" ? numberText(value) : value).trim().replace(/[,\s]/g, "")
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(text)
  if (!m || (!m[2] && !m[3])) return null
  const frac = (m[3] ?? "").padEnd(3, "0")
  const n = BigInt(m[2] || "0") * 100n + BigInt(frac.slice(0, 2)) + (frac.charCodeAt(2) >= 53 ? 1n : 0n)
  const out = Number(m[1] ? -n : n)
  return Number.isSafeInteger(out) ? out + 0 : null
}

// Shortest decimal text of a double, without exponent notation.
function numberText(n: number): string {
  if (!Number.isFinite(n)) return ""
  const s = String(n)
  return /e/i.test(s) ? n.toFixed(3) : s
}

export const fromHundredths = (n: number): number => n / 100

export const lineAmount = (qtyHundredths: number, priceCents: number): number =>
  divRound(BigInt(qtyHundredths) * BigInt(priceCents), 100n)

export const taxAmount = (netCents: number, taxBp: number): number =>
  divRound(BigInt(netCents) * BigInt(taxBp), 10000n)

export type Totals = { net: number; tax: number; total: number }

/** Each line is rounded to the cent, then tax is taken once on the net sum. */
export function totals(lines: { qty: number; price: number }[], taxBp: number): Totals {
  const net = lines.reduce((sum, l) => sum + lineAmount(l.qty, l.price), 0)
  const tax = taxAmount(net, taxBp)
  return { net, tax, total: net + tax }
}

const SYMBOL: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" }

export function formatMoney(cents: number, currency: string): string {
  const abs = Math.abs(cents)
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, ",")
  const text = `${whole}.${String(abs % 100).padStart(2, "0")}`
  const symbol = SYMBOL[currency]
  return `${cents < 0 ? "-" : ""}${symbol ?? `${currency} `}${text}`
}

/** 2400 → "24", 250 → "2.5", 125 → "1.25" */
export function formatHundredths(n: number): string {
  const abs = Math.abs(n)
  const frac = String(abs % 100).padStart(2, "0").replace(/0+$/, "")
  return `${n < 0 ? "-" : ""}${Math.floor(abs / 100)}${frac ? `.${frac}` : ""}`
}
