// Connects the score rules to the bound Notion data source.

import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPage, type NotionPageData, type PageTarget } from "@notionhq/custom-blocks/pages"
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

/** A row reference whose page ID is known: a query row or a page the block just created. */
type RowPage = NotionPage<Extract<PageTarget, { type: "page_id" | "data_source_descendant" }>>

export type SaveState =
  | { status: "idle" }
  | { status: "saving"; score: number }
  | { status: "failed"; score: number; reason: string }
  | Extract<SaveResult, { best: number }>

function scoreOf(data: NotionPageData): number | null {
  const lit = data.getPropertyByKey("lit")
  return lit?.type === "number" && !lit.restricted ? lit.number ?? 0 : null
}

// Unknown roles or scores make the board incomplete. Never use them to create or overwrite a best.
function toRow(key: string, data: NotionPageData): ScoreRow | null {
  const pilot = data.getPropertyByKey("pilot")
  const role = data.getPropertyByKey("role")
  const lit = scoreOf(data)
  if (lit === null || role?.type !== "select" || role.restricted) return null
  return {
    key,
    pilot: (pilot?.type === "title" ? (pilot.title ?? []).map(t => t.plainText).join("") : "") || "Unnamed pilot",
    lit,
    isPlayer: role.select?.name === PLAYER_ROLE,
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
  const loading = query.status === "loading"
  const known = query.items.flatMap(({ page, data }) => {
    const row = toRow(page.target.pageId, data)
    return row ? [{ page, row }] : []
  })
  const readable = query.items.length === known.length
  const complete = query.status === "success" && !query.hasMore && readable
  const player = known.find(({ row }) => row.isPlayer)
  const ready = query.status === "success" && readable && (player !== undefined || complete)
  const savedBest = ready ? (player?.row.lit ?? 0) : null

  // The host confirms a save slightly before the live query shows it. Bridge that moment only.
  const [confirmed, setConfirmed] = useState<number | null>(null)
  useEffect(() => setConfirmed(null), [savedBest])
  const best = savedBest === null ? confirmed : Math.max(savedBest, confirmed ?? 0)

  const latest = useRef({ ready: false, page: undefined as RowPage | undefined })
  const created = useRef<RowPage | undefined>(undefined)
  latest.current = { ready, page: player?.page ?? created.current }

  const store = useMemo<ScoreStore>(
    () => ({
      async read() {
        const { ready, page } = latest.current
        if (!ready) return { status: "error", reason: "The scores database isn’t available." }
        if (!page) return { status: "none" }
        const result = await page.get()
        if (result.status === "error") return { status: "error", reason: explain(result.error) }
        const lit = scoreOf(result.data)
        if (lit === null) return { status: "error", reason: "The current best is unavailable." }
        return { status: "row", key: page.target.pageId, lit }
      },
      async update(key, lit) {
        const page = NotionDataSource.fromKey("scores").page(key)
        const result = await page.updateByKey({ properties: scoreProperties(lit) })
        if (result.status === "error") return { status: "error", reason: explain(result.error) }
        return { status: "ok", lit }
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
        return { status: "ok", lit }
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
    standingFor: (score: number) => (complete ? standing(known.map(({ row }) => row), score) : null),
  }
}
