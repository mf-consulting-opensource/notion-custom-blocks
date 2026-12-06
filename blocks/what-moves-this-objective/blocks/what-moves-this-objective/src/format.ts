const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 })
const one = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const two = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

export const num = (n: number | null) => (n === null ? "–" : nf.format(n).replace("-", "−"))
export const tenth = (n: number) => one.format(n).replace("-", "−")
export const points = (n: number) => two.format(n).replace("-", "−")
export const whole = (n: number | null) => (n === null ? "–" : `${num(n)}%`)
export const pct = (n: number | null) => (n === null ? "–" : `${tenth(n)}%`)
export const withUnit = (n: number | null, unit: string) => (n === null ? "–" : unit === "%" ? `${num(n)}%` : unit ? `${num(n)} ${unit}` : num(n))
export const signed = (n: number, f: (n: number) => string = num) => (n > 0 ? `+${f(n)}` : f(n))
export const shortDay = (iso: string) => (iso ? day.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : "No date")
export const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`
