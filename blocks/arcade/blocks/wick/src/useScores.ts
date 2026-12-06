// Connects the score rules to the bound Notion data source.

import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type SaveResult, saveBest, type ScoreRow, type ScoreStore, standing } from "./scores"

/** The host's ceiling for one query. The default would be 20. */
const MOST_ROWS = 999
/** The Role option that marks the player's row, and the title the block gives that row if it has to create it. */
const PLAYER_ROLE = "Player"
const PLAYER_NAME = "You"
const PENDING_KEY = "wick:unsaved-best"
const PENDING_FOR_MS = 12 * 60 * 60 * 1000

export type SaveState =
  | { status: "idle" }
  | { status: "saving"; score: number }
  | { status: "failed"; score: number; reason: string }
  | Extract<SaveResult, { best: number }>

function toRow(data: NotionPageData): ScoreRow {
  const pilot = data.getPropertyByKey("pilot")
  const lit = data.getPropertyByKey("lit")
  const role = data.getPropertyByKey("role")
  return {
    key: data.pageKey,
    pilot: (pilot?.type === "title" ? pilot.title.map(t => t.plain_text).join("") : "") || "Unnamed pilot",
    lit: (lit?.type === "number" ? lit.number : null) ?? 0,
    isPlayer: role?.type === "select" && role.select?.name === PLAYER_ROLE,
  }
}

const scoreProperties = (lit: number) => ({
  lit: { type: "number" as const, number: lit },
  setOn: { type: "date" as const, date: { start: new Date().toISOString() } },
})

const explain = (error: { code: string }) =>
  error.code === "permission_denied"
    ? "You can view this page but not edit the scores."
    : "Notion didn’t confirm the save."

// A failed save survives a reload or an unmount. Storage can be unavailable in the sandbox.
const pending = {
  read(): number | null {
    try {
      const saved = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null")
      return saved && Date.now() - saved.at < PENDING_FOR_MS ? Number(saved.score) : null
    } catch {
      return null
    }
  },
  write(score: number | null) {
    try {
      if (score === null) localStorage.removeItem(PENDING_KEY)
      else localStorage.setItem(PENDING_KEY, JSON.stringify({ score, at: Date.now() }))
    } catch {
      // Without storage the score stays on screen with its retry button until the block closes.
    }
  },
}

export function useScores() {
  const query = useQuerySubscription(
    NotionDataSource.fromKey("scores").createQuery({ sorts: [{ key: "lit", direction: "descending" }] }),
    { limit: MOST_ROWS },
  )
  const loading = query.status === "loading" || (query.status === "success" && query.value.isLoading)
  const items = query.status === "success" && !loading && !query.value.error ? query.value.items : null
  const complete = query.status === "success" && !query.value.hasMore
  const rows = items?.map(item => toRow(item.data)) ?? null

  // Sorted best first, so this is the player's best row even if someone duplicated it.
  const at = rows?.findIndex(row => row.isPlayer) ?? -1
  const player = at >= 0 ? { page: items![at].page, lit: rows![at].lit } : undefined
  // "No row yet" is only certain when every row was seen. Otherwise a save could create a second one.
  const ready = player !== undefined || (rows !== null && complete)
  const savedBest = ready ? (player?.lit ?? 0) : null

  // The host confirms a save slightly before the live query shows it. Bridge that moment only.
  const [confirmed, setConfirmed] = useState<number | null>(null)
  useEffect(() => setConfirmed(null), [savedBest])
  const best = savedBest === null ? confirmed : Math.max(savedBest, confirmed ?? 0)

  const latest = useRef({ ready: false, page: undefined as NotionPage | undefined })
  const created = useRef<NotionPage | undefined>(undefined)
  latest.current = { ready, page: player?.page ?? created.current }

  const store = useMemo<ScoreStore>(
    () => ({
      async read() {
        const { ready, page } = latest.current
        if (!page) {
          return ready ? { status: "none" } : { status: "error", reason: "The scores database isn’t available." }
        }
        const result = await page.get()
        if (result.status === "error") return { status: "error", reason: explain(result.error) }
        return { status: "row", key: page.getKey(), lit: toRow(result.page).lit }
      },
      async update(_key, lit) {
        const result = await latest.current.page!.updateByKey({ properties: scoreProperties(lit) })
        return result.status === "error"
          ? { status: "error", reason: explain(result.error) }
          : { status: "ok", lit: toRow(result.page).lit }
      },
      async create(lit) {
        const result = await createPage({
          parent: { type: "data_source_key", dataSourceKey: "scores" },
          properties: {
            pilot: { type: "title", title: [{ text: { content: PLAYER_NAME } }] },
            role: { type: "select", select: { name: PLAYER_ROLE } },
            ...scoreProperties(lit),
          },
        })
        if (result.status === "error") return { status: "error", reason: explain(result.error) }
        created.current = result.page
        return { status: "ok", lit: toRow(result.data).lit }
      },
    }),
    [],
  )

  const [save, setSave] = useState<SaveState>({ status: "idle" })
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // One save at a time, so two quick flights can't overwrite each other.
  const submit = useCallback(
    (score: number) => {
      setSave({ status: "saving", score })
      pending.write(score)
      const run = async () => {
        const result = await saveBest(score, store)
        if (result.status === "failed") {
          setSave({ status: "failed", score, reason: result.reason })
          return
        }
        pending.write(null)
        setConfirmed(result.best)
        setSave(result)
      }
      queue.current = queue.current.then(run, run)
    },
    [store],
  )

  // Offer a best that an earlier visit could not save, but only if it still beats the row.
  const offered = useRef(false)
  useEffect(() => {
    if (savedBest === null || offered.current) return
    offered.current = true
    const score = pending.read()
    if (score === null) return
    if (score > savedBest) setSave({ status: "failed", score, reason: "From an earlier flight." })
    else pending.write(null)
  }, [savedBest])

  return {
    best,
    loading,
    unavailable: !loading && !ready,
    save,
    submit,
    /** Null when the whole board isn't known, so a rank is never guessed. */
    standingFor: (score: number) => (rows && complete ? standing(rows, score) : null),
  }
}
