// Connects the game to Notion: the runs database (board and saving) and the viewer's name.

import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { createPage, type NotionPageData } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription, useUserName, useViewer } from "@notionhq/custom-blocks/react"
import type { NotionUser } from "@notionhq/custom-blocks/users"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type Game, type RunResult, startGame } from "./game/game"
import type { Board, SaveState } from "./game/screens"
import { alreadySaved, boardFrom, explain, type RunRow, runProperties } from "./runs"

/** The host's ceiling for one query; the default would be 20. */
const MOST_ROWS = 999

function text(data: NotionPageData, key: string): string {
  const p = data.getPropertyByKey(key)
  if (p?.type === "title" && !p.restricted) return (p.title ?? []).map(t => t.plainText).join("")
  if (p?.type === "rich_text" && !p.restricted) return (p.richText ?? []).map(t => t.plainText).join("")
  return ""
}
function num(data: NotionPageData, key: string): number | null {
  const p = data.getPropertyByKey(key)
  return p?.type === "number" && !p.restricted ? (p.number ?? null) : null
}
function check(data: NotionPageData, key: string): boolean {
  const p = data.getPropertyByKey(key)
  return p?.type === "checkbox" && !p.restricted ? p.checkbox === true : false
}

export function App() {
  const viewer = useViewer()
  if (viewer.status === "success" && viewer.type === "user") return <Named user={viewer.user} />
  return <Stage name={viewer.status === "loading" ? null : "Player"} />
}

function Named({ user }: { user: NotionUser }) {
  const name = useUserName(user)
  return <Stage name={name.status === "success" ? (name.name ?? "Player") : name.status === "loading" ? null : "Player"} />
}

function Stage({ name }: { name: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const game = useRef<Game | null>(null)
  const query = useQuerySubscription(
    NotionDataSource.fromKey("runs").createQuery({ sorts: [{ key: "time", direction: "ascending" }] }),
    { limit: MOST_ROWS },
  )
  const rows: RunRow[] = useMemo(
    () => query.items.map(({ page, data }) => ({
      pageId: page.target.pageId,
      runKey: text(data, "runKey"),
      player: text(data, "player"),
      time: num(data, "time"),
      finished: check(data, "finished"),
      autopilot: check(data, "autopilot"),
    })),
    [query.items],
  )
  const [yourKey, setYourKey] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>({ status: "idle" })
  const pending = useRef<RunResult | null>(null)
  const latestRows = useRef(rows)
  latestRows.current = rows
  const nameRef = useRef(name ?? "Player")
  nameRef.current = name ?? "Player"

  const board: Board = useMemo(() => {
    if (query.status === "error" && query.items.length === 0) return { status: "error", reason: explain(query.error.code, query.error.message) }
    if (query.status === "loading" && query.items.length === 0) return { status: "loading" }
    const b = boardFrom(rows, yourKey)
    return { status: "ready", rows: b.rows, total: b.total }
  }, [query.status, rows, yourKey])

  const place = useMemo(() => (yourKey ? boardFrom(rows, yourKey).place : undefined), [rows, yourKey])

  const saveRun = useCallback(async (run: RunResult) => {
    pending.current = run
    if (alreadySaved(latestRows.current, run.key)) {
      setSave({ status: "saved" })
      return
    }
    setSave({ status: "saving" })
    const created = await createPage({ parent: NotionDataSource.fromKey("runs"), properties: runProperties(run, nameRef.current, new Date()) })
    if (created.status === "error") {
      setSave({ status: "failed", reason: explain(created.error.code, created.error.message) })
      return
    }
    // Read the row back before saying it is saved.
    const read = await created.page.get()
    if (read.status === "error" || num(read.data, "time") !== run.time) {
      setSave({ status: "failed", reason: "NOTION DID NOT CONFIRM THE SAVE" })
      return
    }
    pending.current = null
    setSave({ status: "saved" })
  }, [])

  useEffect(() => {
    if (!canvas.current) return
    const g = startGame(canvas.current, {
      onRunEnd(run) {
        setYourKey(run.finished && !run.autopilot ? run.key : null)
        void saveRun(run)
      },
      onRetrySave() {
        if (pending.current) void saveRun(pending.current)
      },
    })
    game.current = g
    return () => g.destroy()
  }, [saveRun])

  useEffect(() => game.current?.setBoard(board), [board])
  useEffect(() => game.current?.setSave(save.status === "saved" && place ? { status: "saved", place } : save), [save, place])
  useEffect(() => game.current?.setPlayer(name ?? "…"), [name])

  return (
    <div className="stage">
      <canvas ref={canvas} aria-label="BACKLOG, a first-person game. Click to play; W and S move, arrows turn, Space fires, E opens doors." />
    </div>
  )
}
