// Small formatting helpers shared by the HUD, the stats screen and the board.

/** 127.4 -> "2:07.4". Tenths are truncated so a time never shows better than it was. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "-:--.-"
  const tenths = Math.floor(seconds * 10 + 1e-6)
  const m = Math.floor(tenths / 600)
  const s = Math.floor((tenths % 600) / 10)
  return `${m}:${String(s).padStart(2, "0")}.${tenths % 10}`
}

/** Seconds rounded down to a tenth, the value written to Notion. */
export const tenths = (seconds: number) => Math.floor(seconds * 10 + 1e-6) / 10

export const ratio = (n: number, total: number) => `${n}/${total}`

/** Upper-case ASCII for the bitmap font: accents dropped, unknown characters removed, length capped. */
export function fontSafe(text: string, max = 18): string {
  const plain = text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "SS").toUpperCase()
  const kept = plain.replace(/[^A-Z0-9 .,:!?'\-/+()%#]/g, "").replace(/\s+/g, " ").trim()
  return kept.length > max ? `${kept.slice(0, max - 1).trimEnd()}.` : kept
}

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "TH" : ["TH", "ST", "ND", "RD"][n % 10] ?? "TH"
  return `${n}${s}`
}
