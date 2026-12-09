// The Runs database rules: what counts on the board, where your run placed, what a saved run looks like.

import { fontSafe } from "./game/format.ts"
import type { BoardRow } from "./game/screens.ts"

export type RunRow = {
  pageId: string
  runKey: string
  player: string
  time: number | null
  finished: boolean
  autopilot: boolean
}

export type RunToSave = {
  key: string
  time: number
  kills: number
  killsTotal: number
  secrets: number
  secretsTotal: number
  finished: boolean
  autopilot: boolean
}

/** Finished, human runs with a time, fastest first. Ties keep a stable order by key. */
export function eligible(rows: RunRow[]): RunRow[] {
  return rows
    .filter(r => r.finished && !r.autopilot && r.time !== null && r.time > 0)
    .sort((a, b) => a.time! - b.time! || a.runKey.localeCompare(b.runKey))
}

/** The top `limit` rows, plus your row at the end with its real rank if it is further down. */
export function boardFrom(rows: RunRow[], yourKey: string | null, limit = 6): { rows: BoardRow[]; total: number; place?: { rank: number; of: number } } {
  const list = eligible(rows)
  const at = yourKey ? list.findIndex(r => r.runKey === yourKey) : -1
  const shown: BoardRow[] = list.slice(0, limit).map((r, i) => ({ rank: i + 1, name: r.player || "Player", time: r.time!, you: i === at }))
  if (at >= limit) shown[shown.length - 1] = { rank: at + 1, name: list[at].player || "Player", time: list[at].time!, you: true }
  return { rows: shown, total: list.length, ...(at >= 0 ? { place: { rank: at + 1, of: list.length } } : {}) }
}

/** True when a run with this key is already in the database (a retry must not add a second row). */
export const alreadySaved = (rows: RunRow[], runKey: string) => rows.some(r => r.runKey === runKey)

/** The row title: the viewer's name, or a neutral fallback. */
export const playerTitle = (name: string | null | undefined) => (name && name.trim() ? name.trim().slice(0, 60) : "Player")

/** Property values for a new row, by declared key. */
export function runProperties(run: RunToSave, player: string, now: Date) {
  const text = (plainText: string) => [{ plainText }]
  return {
    player: { type: "title" as const, title: text(playerTitle(player)) },
    time: { type: "number" as const, number: run.time },
    kills: { type: "number" as const, number: run.kills },
    killsTotal: { type: "number" as const, number: run.killsTotal },
    secrets: { type: "number" as const, number: run.secrets },
    secretsTotal: { type: "number" as const, number: run.secretsTotal },
    finished: { type: "checkbox" as const, checkbox: run.finished },
    autopilot: { type: "checkbox" as const, checkbox: run.autopilot },
    playedAt: { type: "date" as const, date: { start: now.toISOString() } },
    runKey: { type: "rich_text" as const, richText: text(run.key) },
  }
}

/** A short, honest reason for the stats screen. */
export function explain(code: string | undefined, message?: string): string {
  if (code === "grant_required") return "THE BLOCK NEEDS ACCESS. APPROVE IT IN NOTION"
  if (code === "permission_denied") return "YOU CAN VIEW THIS PAGE BUT NOT ADD RUNS"
  if (code === "unmapped_property") return "THE RUNS DATABASE IS MISSING A PROPERTY"
  return fontSafe(message || "NOTION DID NOT CONFIRM THE SAVE", 48)
}
