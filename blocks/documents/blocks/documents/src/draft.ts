import type { Plain, SourceKey } from "../../../src/shared/schema.ts"

// Edits that Notion hasn't confirmed yet, laid over the rows the live query delivers. Typing stays
// instant, and a snapshot that arrives mid-edit can't put an older value back into the field.

export type Row = { id: string } & Record<string, Plain>
export type Update = { source: SourceKey; id: string; values: Record<string, Plain> }
type Entry = { source: SourceKey; id: string; key: string; value: Plain; state: "dirty" | "saving" | "saved"; at: number }

const HOLD_MS = 5000

export class Draft {
  private entries = new Map<string, Entry>()

  set(source: SourceKey, id: string, key: string, value: Plain): void {
    this.entries.set(`${source}:${id}:${key}`, { source, id, key, value, state: "dirty", at: 0 })
  }

  apply<T extends Row>(source: SourceKey, row: T): T {
    let out = row
    for (const e of this.entries.values()) {
      if (e.source === source && e.id === row.id && out[e.key] !== e.value) out = { ...out, [e.key]: e.value }
    }
    return out
  }

  get dirty(): boolean { return [...this.entries.values()].some((e) => e.state === "dirty") }
  get saving(): boolean { return [...this.entries.values()].some((e) => e.state === "saving") }

  /** Everything unsaved, one update per row. Marks it as being saved. */
  take(): Update[] {
    const rows = new Map<string, Update>()
    for (const e of this.entries.values()) {
      if (e.state !== "dirty") continue
      e.state = "saving"
      const id = `${e.source}:${e.id}`
      if (!rows.has(id)) rows.set(id, { source: e.source, id: e.id, values: {} })
      rows.get(id)!.values[e.key] = e.value
    }
    return [...rows.values()]
  }

  /** A value typed while its predecessor was being saved is left alone. */
  settle(update: Update, ok: boolean, now: number): void {
    for (const [key, value] of Object.entries(update.values)) {
      const e = this.entries.get(`${update.source}:${update.id}:${key}`)
      if (e?.state !== "saving" || e.value !== value) continue
      e.state = ok ? "saved" : "dirty"
      e.at = now
    }
  }

  /** Drops saved edits once the live row shows them, or after a few seconds if someone else changed it. */
  prune(source: SourceKey, rows: Row[], now: number): void {
    const byId = new Map(rows.map((r) => [r.id, r]))
    for (const [k, e] of this.entries) {
      if (e.source !== source || e.state !== "saved") continue
      if (byId.get(e.id)?.[e.key] === e.value || now - e.at > HOLD_MS) this.entries.delete(k)
    }
  }
}

/** "INV-2026-042" → "INV-2026-043", past every number already in use with that prefix. */
export function nextNumber(current: string, used: string[]): string {
  const m = /^(.*?)(\d+)$/.exec(current)
  if (!m) return current ? `${current}-2` : "1"
  const [, prefix, digits] = m as unknown as [string, string, string]
  let max = Number(digits)
  for (const u of used) if (u.startsWith(prefix) && /^\d+$/.test(u.slice(prefix.length))) max = Math.max(max, Number(u.slice(prefix.length)))
  return prefix + String(max + 1).padStart(digits.length, "0")
}
