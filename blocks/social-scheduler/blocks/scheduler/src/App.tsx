// Social scheduler custom block: Inbox · Write · Week · Published.
import { openRow } from "./pageId.ts"
import { useTheme } from "@notionhq/custom-blocks/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { sentText } from "./lib/mentions.ts"
import { cutList } from "./lib/cut-list.ts"
import { hook } from "./cards.tsx"
import { CutPanel } from "./Cuts.tsx"
import { archivePost, createPost, createSignal, nid, postingNow, requestAction, requestEdit, requestSend, saveText, setSignalStatus, toPost, unarchivePost, useCuts, usePosts, useSignals, type Post, type RowPage, type Signal, type When } from "./data.ts"
import { Icon, Logo } from "./icons.tsx"
import { Inbox, SourcePanel } from "./Inbox.tsx"
import { hide, NO_DELETES, restore, savedText, settle, visible } from "./deletes.ts"
import { Picker } from "./Picker.tsx"
import { Published } from "./Published.tsx"
import { dayLabel, hm, nextFreeSlot, relShort, TZ } from "./time.ts"
import { stillValid, type Moves } from "./moves.ts"
import { Week } from "./Week.tsx"
import { Write, type View } from "./Write.tsx"

export type Screen = "inbox" | "write" | "week" | "published"
/** The draft being edited. `seq` identifies it even before its row exists, so a late row creation never lands on another draft. */
type Current = { seq: number; key: string | null; signalId: string | null; intendedAt: string | null; cutId?: string | null }
type Toast = { id: number; msg: string; action?: { label: string; act: () => void } }
type LastSend = { key: string; acceptedAt: number | null }
/**
 * A request the block waits on to report back (an edit, or the unschedule before a delete).
 * `id` is the request's own id (null until the write returns); `seen` = the row showed it.
 * Success is recognised from the end state too, so a skipped snapshot never strands a watch;
 * a watch expires after WATCH_MS.
 */
type Watch = { key: string; id: string | null; seen: boolean; at: number; text?: string }
const WATCH_MS = 2 * 60_000

const MAX_CHARS = 3000
const NONE: Post[] = []

export function App() {
  const theme = useTheme()
  useEffect(() => {
    document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light"
  }, [theme])

  const postsQ = usePosts()
  const signalsQ = useSignals()
  const cutsQ = useCuts()
  const cuts = cutsQ.status === "ready" ? cutsQ.items : []
  // Delivered rows with this block's own deletes and restores laid over them (deletes.ts).
  const delivered = postsQ.status === "ready" ? postsQ.items : NONE
  const [deletes, setDeletes] = useState(NO_DELETES)
  useEffect(() => setDeletes((d) => settle(d, postsQ)), [postsQ])
  const posts = useMemo(() => visible(deletes, delivered), [deletes, delivered])
  const signals = signalsQ.status === "ready" ? signalsQ.items : []
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 5_000)
    return () => clearInterval(t)
  }, [])

  const [screen, setScreen] = useState<Screen>("write")
  const seqRef = useRef(0)
  const [cur, setCur] = useState<Current>({ seq: 0, key: null, signalId: null, intendedAt: null })
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<View>("desktop")
  const [panelHidden, setPanelHidden] = useState(false)
  const [layer, setLayer] = useState<"picker" | "sheet" | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [lastSend, setLastSend] = useState<LastSend | null>(null)
  /** Key of the queued post whose text is being edited; the text stays local until Update in the queue. */
  const [editing, setEditing] = useState<string | null>(null)
  const [lastEdit, setLastEdit] = useState<Watch | null>(null)
  const [deleting, setDeleting] = useState<Watch[]>([])
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  /** Rows whose archive is in flight: one delete per row. */
  const archiving = useRef(new Set<string>())
  const refs = useRef(new Map<string, RowPage>())
  const creating = useRef(new Map<number, Promise<RowPage>>())
  const pendingSignal = useRef(new Map<number, Promise<string | null>>())
  /** Draft seq → the row status when ⌘↵ was pressed; one request per press until that status changes. */
  const sendingNow = useRef(new Map<number, string>())
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const byKey = useMemo(() => new Map(posts.map((p) => [p.key, p])), [posts])
  const sigByKey = useMemo(() => new Map(signals.map((s) => [s.key, s])), [signals])
  const post = cur.key ? (byKey.get(cur.key) ?? null) : null
  const signalId = post?.signalIds[0] ?? cur.signalId
  const signal = signalId ? (sigByKey.get(signalId) ?? null) : null
  // The social cut beside the current draft, with its list state (stale, used) for the panel.
  const usedCuts = useMemo(() => new Set(posts.flatMap((p) => p.socialCutIds)), [posts])
  const cutStates = useMemo(() => new Map(cutList(cuts, { usedKeys: usedCuts, showUsed: true }).items.map((c) => [c.key, c])), [cuts, usedCuts])
  const cutKey = post?.socialCutIds[0] ?? cur.cutId ?? null
  const cutRow = cutKey ? (cuts.find((c) => c.key === cutKey) ?? null) : null
  // A linked cut outside the Inbox list (e.g. Dropped later) still shows, with its state.
  const cut = cutRow ? (cutStates.get(cutRow.key) ?? { ...cutRow, used: true, stale: false }) : null
  const refOf = (key: string) => refs.current.get(nid(key)) ?? byKey.get(nid(key))?.ref ?? null
  /** The post on screen right now, for async work that outlives the render it started in. */
  const curKeyRef = useRef(cur.key)
  curKeyRef.current = cur.key
  const editingNow = editing !== null && editing === post?.key && post.status === "scheduled"
  // A post that isn't editable shows the row's text (the publisher may put the queue's text back after a failed edit).
  const shownText = post && post.status !== "draft" && post.status !== "failed" && !editingNow ? post.text : text

  const toast = useCallback((msg: string, action?: Toast["action"]) => {
    const id = Math.random()
    setToasts((t) => [...t.slice(-2), { id, msg, ...(action ? { action } : {}) }])
    // A toast with Undo stays long enough to reach for it.
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 8000 : 3600)
  }, [])
  const fail = (err: unknown) => toast(`Notion didn't save that: ${(err as Error).message}`)

  const taken = posts.filter((p) => (p.status === "scheduled" || p.status === "sending") && p.scheduledFor).map((p) => p.scheduledFor!)
  const slot = nextFreeSlot(now, taken.filter((t) => !post || post.scheduledFor !== t))

  /* ---------- current post & autosave ---------- */
  // Rows are created on the first character, so there are no empty rows to clean up.
  // A draft emptied by hand stays (hidden from the rail) — the block never trashes pages.
  const pendingSave = useRef<(() => Promise<boolean>) | null>(null)
  /** The autosave in flight (true = saved), so Delete can wait for the last keystrokes. */
  const activeSave = useRef<Promise<boolean> | null>(null)
  const leave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const run = pendingSave.current
    pendingSave.current = null
    if (run) void run()
    dropEdit()
  }
  /** Leaving a queued post mid-edit drops the unsent text, with Undo to pick it up again. */
  const dropEdit = () => {
    if (!editing) return
    const key = editing
    const p = byKey.get(key)
    setEditing(null)
    if (!p || text === p.text) return
    const saved = text
    toast("Edit not sent", {
      label: "Undo",
      act: () => {
        setCur({ seq: ++seqRef.current, key, signalId: null, intendedAt: null })
        setText(saved)
        setEditing(key)
        setScreen("write")
        setLayer(null)
      },
    })
  }

  const open = useCallback(
    (key: string) => {
      leave()
      const p = byKey.get(key)
      setCur({ seq: ++seqRef.current, key, signalId: null, intendedAt: null })
      setText(p?.text ?? "")
      setScreen("write")
      setLayer(null)
      setTimeout(() => textareaRef.current?.focus(), 0)
    },
    [byKey, leave],
  )

  const newPost = useCallback(
    (opts: { signalId?: string; intendedAt?: string; text?: string; signalPending?: Promise<string | null>; cutId?: string } = {}) => {
      leave()
      const seq = ++seqRef.current
      if (opts.signalPending) pendingSignal.current.set(seq, opts.signalPending)
      setCur({ seq, key: null, signalId: opts.signalId ?? null, intendedAt: opts.intendedAt ?? null, cutId: opts.cutId ?? null })
      setText(opts.text ?? "")
      setScreen("write")
      setPanelHidden(false)
      setLayer(null)
      setTimeout(() => textareaRef.current?.focus(), 0)
    },
    [leave],
  )

  /** Creates draft `seq`'s row once (later calls get the same promise). */
  const startRow = (seq: number, value: string, signalId: string | null, cutId: string | null): Promise<RowPage> => {
    let pending = creating.current.get(seq)
    if (!pending) {
      pending = (async () => {
        const waiting = pendingSignal.current.get(seq)
        const sid = signalId ?? (waiting ? await waiting : null) ?? undefined
        return createPost({ text: value, ...(sid ? { signalId: sid } : {}), ...(cutId ? { socialCutId: cutId } : {}) }).then((ref) => ({ ref, sid }))
      })().then(({ ref, sid }) => {
        const key = nid(ref.target.pageId)
        refs.current.set(key, ref)
        // Only the draft that asked for this row gets its key.
        setCur((c) => (c.seq === seq ? { ...c, key } : c))
        const s = sid ? sigByKey.get(sid) : null
        if (s && s.status === "Unprocessed") void setSignalStatus(s.ref, "In Use").catch(() => undefined)
        return ref
      }, (err) => {
        creating.current.delete(seq) // let the next save try again
        throw err
      })
      creating.current.set(seq, pending)
      // Keep the resolved promise for this draft: later saves reuse the same row.
    }
    return pending
  }

  /** Ensures the current post has a row (created on first text, or at once for a cut) and returns its reference. */
  const ensureRow = useCallback(
    async (value: string): Promise<RowPage> => {
      if (cur.key) {
        const r = refOf(cur.key)
        if (r) return r
      }
      return startRow(cur.seq, value, cur.signalId, cur.cutId ?? null)
    },
    [cur.key, cur.seq, cur.signalId, cur.cutId, sigByKey],
  )

  const onText = (value: string) => {
    // From the confirming press until the row shows the request, the text is what was confirmed: no edits, no autosave.
    if (sendingNow.current.has(cur.seq)) return
    setText(value)
    if (editingNow) return // held locally until Update in the queue
    if (!cur.key && !value.trim()) return
    setSaving(true)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const save = async (): Promise<boolean> => {
      try {
        const ref = await ensureRow(value)
        const after = await saveText(ref, value)
        setDeletes((d) => savedText(d, nid(ref.target.pageId), value, after))
        return true
      } catch (err) {
        fail(err)
        return false
      } finally {
        setSaving(false)
      }
    }
    // Saves run one after another, so an older one can never land after a newer one (or after a send's write).
    const run = () => (activeSave.current = (activeSave.current ?? Promise.resolve(true)).catch(() => false).then(save))
    pendingSave.current = run
    saveTimer.current = setTimeout(() => {
      pendingSave.current = null
      void run()
    }, 600)
  }

  const flush = async (): Promise<RowPage | null> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    pendingSave.current = null
    if (!text.trim() && !post?.media.length && !cutKey) return null
    // Autosaves already on their way carry older text: let the chain drain first, so ours is the last write.
    await activeSave.current?.catch(() => undefined)
    const ref = await ensureRow(text)
    const after = await saveText(ref, text)
    setDeletes((d) => savedText(d, nid(ref.target.pageId), text, after))
    setSaving(false)
    return ref
  }

  /* ---------- sending ---------- */
  const shake = () => {
    const c = document.getElementById("card")
    if (!c) return
    c.classList.remove("shake")
    void c.offsetWidth
    c.classList.add("shake")
  }
  const preflight = () => {
    if (!text.trim() && !post?.media.length && !cutKey) {
      shake()
      toast("Write something first")
      return false
    }
    // LinkedIn counts what it gets: every @Name loses its @ (lib/mentions.ts).
    if (Array.from(sentText(text)).length > MAX_CHARS) {
      shake()
      toast("LinkedIn stops at 3,000 characters. Trim a little.")
      return false
    }
    return true
  }
  /** Resolves true once the request is on the row (the publisher takes it from there). */
  const send = async (when: When): Promise<boolean> => {
    // The moment of the press: a post-now's 30-minute consent counts from here, not from the end of the save.
    const pressedAt = new Date().toISOString()
    // Never overwrite a request still in flight (an edit, unschedule, …) with a reschedule.
    if (post && (post.status === "sending" || post.pendingAction)) {
      toast("The queue is still working on this post — try again in a moment")
      return false
    }
    // A post the queue already has only moves: its text is the queue's (or an edit's), never the local copy.
    // Publishing at once is never a move: a post the queue holds goes out now through Retry.
    if (post?.queueId && when.kind === "now") {
      toast("The queue already has this post — use Retry now")
      return false
    }
    if (post?.queueId) {
      if (post.status !== "scheduled" && post.status !== "failed") return false
      try {
        await requestAction(post.ref, "reschedule", when)
        setLastSend({ key: post.key, acceptedAt: null })
        return true
      } catch (err) {
        fail(err)
        return false
      }
    }
    if (!preflight()) return false
    // One request per press: a second ⌘↵ before the row shows "Sending" is ignored.
    // Held until the row acknowledges the request (see the effect below) or the write fails; 60 s safety net.
    const seq = cur.seq
    if (sendingNow.current.has(seq)) return false
    sendingNow.current.set(seq, post?.status ?? "draft")
    setTimeout(() => sendingNow.current.delete(seq), 60_000)
    try {
      const ref = await flush()
      if (!ref) {
        sendingNow.current.delete(seq)
        return false
      }
      const key = nid(ref.target.pageId)
      await requestSend(ref, when, text, pressedAt)
      setLastSend({ key, acceptedAt: null })
      return true
    } catch (err) {
      sendingNow.current.delete(seq)
      fail(err)
      return false
    }
  }
  const sendNext = () => {
    if (post && post.status !== "draft" && post.status !== "failed") return
    const target = cur.intendedAt ?? slot
    if (!target) return toast("No free queue slot — pick a time")
    void send(cur.intendedAt ? { kind: "exact", at: cur.intendedAt } : { kind: "queue" })
  }
  /** Publish the draft at once (the button asks once more before calling this). */
  const postNow = async (): Promise<boolean> => {
    if (post && post.status !== "draft" && post.status !== "failed") return false
    return send({ kind: "now" })
  }
  const act = async (action: "unschedule" | "retry", p: Post | null = post) => {
    if (!p) return
    try {
      await requestAction(p.ref, action)
      if (action === "unschedule") setLastSend(null)
    } catch (err) {
      fail(err)
    }
  }

  /* ---------- editing a queued post ---------- */
  const personal = (p: Post | null): p is Post => p?.account === "Personal"
  const startEdit = () => {
    if (!post || post.status !== "scheduled" || !personal(post)) return
    setEditing(post.key)
    setText(post.text)
    setTimeout(() => {
      const ta = textareaRef.current
      ta?.focus()
      ta?.setSelectionRange(ta.value.length, ta.value.length)
    }, 0)
  }
  /** Cancel keeps the unsent text one Undo away, like leaving the post. */
  const cancelEdit = () => {
    dropEdit()
    if (post) setText(post.text)
  }
  const commitEdit = async () => {
    if (!post || !editingNow || !personal(post)) return
    if (text === post.text) {
      setEditing(null)
      return
    }
    if (!preflight()) return
    const watch: Watch = { key: post.key, id: null, seen: false, at: Date.now(), text }
    setLastEdit(watch)
    try {
      const id = await requestEdit(post.ref, text)
      setEditing(null)
      setLastEdit((w) => (w && w.at === watch.at ? { ...w, id } : w))
    } catch (err) {
      setLastEdit(null)
      fail(err)
    }
  }
  // A queued post that stops being queued mid-edit (it went out, or moved elsewhere) leaves edit mode.
  useEffect(() => {
    if (!editing) return
    const p = byKey.get(editing)
    if (p && p.status !== "scheduled") {
      setEditing(null)
      if (p.pendingAction === "edit") return // our own Update in the queue, seen before its write resolved
      if (p.key === cur.key) setText(p.text)
      toast(p.status === "published" || p.status === "sending" ? "It went out before your edit — the edit wasn't sent" : "Edit stopped: the post changed")
    }
  }, [byKey, editing])
  // Report a committed edit. Done = the row no longer carries our request after showing it, or it
  // shows our text with no request at all (the publisher finished between snapshots).
  useEffect(() => {
    if (!lastEdit) return
    const p = byKey.get(lastEdit.key)
    if (!p || Date.now() - lastEdit.at > WATCH_MS) return setLastEdit(null)
    const ours = lastEdit.id !== null && p.request?.id === lastEdit.id
    if (ours) {
      if (!lastEdit.seen) setLastEdit({ ...lastEdit, seen: true })
      return
    }
    const landed = !p.request && p.text === lastEdit.text && !p.error
    if (landed) {
      setLastEdit(null)
      toast("Updated in the queue")
    } else if (lastEdit.seen) {
      setLastEdit(null)
      toast(p.error ? `Edit not sent: ${p.error}` : "Edit not sent")
    }
  }, [byKey, lastEdit])

  /* ---------- deleting (archive the row; Undo = unarchive) ---------- */
  const archiveNow = async (p: Post, wasQueued: boolean) => {
    if (p.key === curKeyRef.current) {
      // Save the last keystrokes first (or wait for the save in flight), so Undo brings back what was typed.
      if (saveTimer.current) clearTimeout(saveTimer.current)
      const run = pendingSave.current
      pendingSave.current = null
      const saved = run ? await run() : activeSave.current ? await activeSave.current : true
      if (!saved) {
        toast("Not deleted: the last change didn't save")
        return
      }
    }
    if (archiving.current.has(p.key)) return
    archiving.current.add(p.key)
    try {
      await archivePost(p.ref)
    } catch (err) {
      toast(`Notion didn't delete that: ${(err as Error).message}`)
      return
    } finally {
      archiving.current.delete(p.key)
    }
    // Off the list now: the live query can keep delivering an archived row.
    setDeletes((d) => hide(d, p))
    if (p.key === curKeyRef.current) {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      pendingSave.current = null
      setEditing(null)
      newPost()
    }
    toast(wasQueued ? "Deleted · out of the queue" : p.status === "failed" ? "Deleted" : "Draft deleted", {
      label: "Undo",
      act: () =>
        void unarchivePost(p.ref).then(
          (back) => {
            setDeletes((d) => restore(d, back ?? p))
            toast(wasQueued ? "Restored as a draft — schedule it again if it should go out" : "Restored")
          },
          (err) => toast(`Notion didn't restore that: ${(err as Error).message}`),
        ),
    })
  }
  const deletePost = async (p: Post) => {
    if (!personal(p) || p.status === "sending" || p.status === "published") return
    if (deleting.some((d) => d.key === p.key && Date.now() - d.at < WATCH_MS)) return
    if (!p.queueId && !p.request) return archiveNow(p, false)
    // In the queue (queued, or an errored post the queue holds): take it out first, then archive once the row is a plain draft.
    const watch: Watch = { key: p.key, id: null, seen: false, at: Date.now() }
    setDeleting((d) => [...d.filter((x) => x.key !== p.key), watch])
    try {
      const id = await requestAction(p.ref, "unschedule")
      setDeleting((d) => d.map((x) => (x.key === p.key && x.at === watch.at ? { ...x, id } : x)))
      if (lastSend?.key === p.key) setLastSend(null)
      toast("Taking it out of the queue, then deleting")
    } catch (err) {
      setDeleting((d) => d.filter((x) => x.at !== watch.at))
      fail(err)
    }
  }
  // Done = out of the queue with no request left (recognised even if the unschedule request was never
  // seen); failed = our request was seen and cleared while the queue still has the post.
  useEffect(() => {
    if (!deleting.length) return
    let changed = false
    const next: Watch[] = []
    for (const d of deleting) {
      const p = byKey.get(d.key)
      if (!p) {
        changed = true
        continue
      }
      const ours = d.id !== null && p.request?.id === d.id
      // While the row still carries our unschedule request, keep waiting (the publisher may take a while).
      if (!ours && Date.now() - d.at > WATCH_MS) {
        changed = true
        toast("Couldn't confirm the delete — the post is kept")
        continue
      }
      if (ours) {
        if (!d.seen) changed = true
        next.push({ ...d, seen: true })
        continue
      }
      if (!p.queueId && !p.request) {
        changed = true
        void archiveNow(p, true)
        continue
      }
      if (d.seen && !p.request) {
        changed = true
        toast(`Couldn't take it out of the queue${p.error ? `: ${p.error}` : ""} — not deleted`)
        continue
      }
      next.push(d)
    }
    if (changed) setDeleting(next)
  }, [byKey, deleting])

  // Release the send lock once the current row shows the request was taken up.
  useEffect(() => {
    const pressedAt = sendingNow.current.get(cur.seq)
    if (post && pressedAt !== undefined && post.status !== pressedAt) sendingNow.current.delete(cur.seq)
  }, [post?.status, cur.seq])

  // The receipt: when the row we just sent turns Scheduled, say so (Undo for 10 s).
  useEffect(() => {
    if (!lastSend || lastSend.acceptedAt) return
    const p = byKey.get(lastSend.key)
    if (p && postingNow(p) && p.sendStatus === "Scheduled") {
      // Gone to LinkedIn: no Undo (the queue can't stop a post that is going out).
      setLastSend(null)
      toast("Simulating the post now")
    } else if (p?.status === "scheduled" && p.scheduledFor) {
      setLastSend({ ...lastSend, acceptedAt: Date.now() })
      toast(`Simulated · queued for ${relShort(p.scheduledFor, new Date())}`, { label: "Undo", act: () => void act("unschedule", p) })
    } else if (p?.status === "failed") {
      setLastSend(null)
      shake()
    }
  }, [byKey, lastSend])
  const fresh = lastSend && lastSend.key === post?.key && lastSend.acceptedAt && +now - lastSend.acceptedAt < 60_000 ? { undo: Date.now() - lastSend.acceptedAt < 10_000 } : null

  const media = async () => {
    if (post && post.status !== "draft" && post.status !== "failed") return
    if (cutKey) return toast("This post's media is the social cut")
    try {
      const ref = cur.key ? refOf(cur.key) : await ensureRow(text)
      if (ref) {
        const opened = await openRow(ref.target.pageId)
        if (opened.status === "error") toast(opened.error.message)
      }
    } catch (err) {
      fail(err)
    }
  }

  /* ---------- lists ---------- */
  const sortByEdit = (a: Post, b: Post) => Date.parse(b.lastEdited) - Date.parse(a.lastEdited)
  const drafts = posts.filter((p) => p.status === "draft" && (p.text.trim() || p.media.length || p.socialCutIds.length || p.key === cur.key)).sort(sortByEdit)
  const queued = posts.filter((p) => p.status === "scheduled" || p.status === "sending").sort((a, b) => Date.parse(a.scheduledFor ?? "9999") - Date.parse(b.scheduledFor ?? "9999"))
  const failed = posts.filter((p) => p.status === "failed").sort(sortByEdit)

  /* ---------- signals (Inbox) ---------- */
  const capture = async (title: string, thenWrite: boolean) => {
    const created = createSignal(title).then(
      (ref) => nid(ref.target.pageId),
      (err) => {
        fail(err)
        return null
      },
    )
    if (thenWrite) {
      // Open Write at once; the post row waits for the signal before it is created.
      newPost({ signalPending: created })
      const seq = seqRef.current
      void created.then((key) => key && setCur((c) => (c.seq === seq && !c.signalId ? { ...c, signalId: key } : c)))
      return null
    }
    const key = await created
    if (key) toast("Captured")
    return key
  }
  const archive = async (s: Signal) => {
    const prev = s.status
    try {
      if (prev === "Archived") {
        await setSignalStatus(s.ref, "Unprocessed")
        toast("Restored")
      } else {
        await setSignalStatus(s.ref, "Archived")
        toast("Archived", { label: "Undo", act: () => void setSignalStatus(s.ref, prev) })
      }
    } catch (err) {
      fail(err)
    }
  }
  /* ---------- social cuts (Inbox · Cuts) ---------- */
  // Switch to Write synchronously (avoids a race on the block key); the row, with its
  // Social Cut relation, is created behind it, and typing reuses that same row.
  const writeFromCut = (key: string) => {
    newPost({ cutId: key })
    const seq = seqRef.current
    void startRow(seq, "", null, key).catch(fail)
  }
  const postsOfCut = (key: string) => posts.filter((p) => p.socialCutIds.includes(key))

  const postsOfSignal = (sid: string) => posts.filter((p) => p.signalIds.includes(sid) && (p.text.trim() || p.media.length || p.key === cur.key))

  const panel =
    signal && !panelHidden ? (
      <SourcePanel signal={signal} posts={postsOfSignal(signal.key)} here={post?.key ?? "new"} now={now} onOpen={open} onHide={() => setPanelHidden(true)} />
    ) : cut && !panelHidden ? (
      <CutPanel cut={cut} posts={postsOfCut(cut.key)} here={post?.key ?? "new"} now={now} onOpen={open} onHide={() => setPanelHidden(true)} />
    ) : null

  /* ---------- keyboard ---------- */
  const go = (s: Screen) => {
    if (s !== "write") dropEdit() // leaving Write with an unsent edit: "Edit not sent · Undo"
    setScreen(s)
    setLayer(null)
    if (s === "write") setTimeout(() => !text && textareaRef.current?.focus(), 0)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.matches?.("input, textarea:not([readonly])")
      const meta = e.metaKey || e.ctrlKey
      if (e.key === "Escape") {
        if (layer) setLayer(null)
        else if (typing) t.blur()
        return
      }
      if (meta && e.key === "Enter" && screen === "write" && !layer) {
        e.preventDefault()
        if (editingNow) void commitEdit()
        else if (e.shiftKey) {
          if (post?.status !== "sending" && post?.status !== "published") setLayer("picker")
        }
        else sendNext()
        return
      }
      if (meta && (e.key === "z" || e.key === "Z") && !typing && fresh?.undo) {
        e.preventDefault()
        void act("unschedule")
        return
      }
      if (typing || meta || e.altKey || layer === "picker") return
      const k = e.key
      if (k === "?") return setLayer(layer === "sheet" ? null : "sheet")
      if (layer) return
      if ("1234".includes(k) && k.length === 1) return go((["inbox", "write", "week", "published"] as const)[Number(k) - 1]!)
      if (k === "n" || k === "N") {
        e.preventDefault()
        return newPost()
      }
      if (k === "i" || k === "I") {
        e.preventDefault()
        dropEdit()
        setScreen("inbox")
        setTimeout(() => document.getElementById("capture")?.focus(), 0)
        return
      }
      if (screen === "write") {
        if (k === "m" || k === "M") void media()
        else if ((k === "s" || k === "S") && (signal || cut)) setPanelHidden((h) => !h)
        else if (k === "d" || k === "D") setView((v) => (v === "desktop" ? "mobile" : "desktop"))
        else if ((k === "e" || k === "E") && post?.status === "scheduled" && !editingNow) {
          e.preventDefault()
          startEdit()
        } else if (k === "e" || k === "E" || k === "Enter") {
          const ta = textareaRef.current
          if (ta && !ta.readOnly) {
            e.preventDefault()
            ta.focus()
            ta.setSelectionRange(ta.value.length, ta.value.length)
          }
        }
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  /* ---------- render ---------- */
  const loading = postsQ.status === "loading" || signalsQ.status === "loading" // cuts load behind: a missing binding never blocks Write
  const error = postsQ.status === "error" ? postsQ.message : signalsQ.status === "error" ? signalsQ.message : null
  const freshInbox = signals.filter((s) => s.status !== "Used" && s.status !== "Archived").length
  const tab = (k: Screen, label: string, n?: number, extra?: React.ReactNode) => (
    <button className={screen === k ? "on" : ""} onClick={() => go(k)}>
      {label}
      {n != null && <span className="n">{n}</span>}
      {extra}
    </button>
  )

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><Logo />Social scheduler</div>
        <nav className="nav">
          {tab("inbox", "Inbox", freshInbox)}
          {tab("write", "Write")}
          {tab("week", "Week", undefined, failed.length ? <span className="dot" title="Needs attention" /> : null)}
          {tab("published", "Published")}
        </nav>
        <span className="sp" />
        <div className="rt">
          <span className="sim-chip" title="This block never publishes anything: a simulated publisher answers in Notion">Sending is simulated</span>
          <span className="clock" title={TZ}>{dayLabel(now)} · {hm(now)}</span>
          <button className="ib" onClick={() => setLayer(layer === "sheet" ? null : "sheet")} title="Shortcuts (?)"><Icon name="key" /></button>
        </div>
      </header>
      {error && <div className="banner"><Icon name="warn" /><span><b>Notion couldn't load the posts.</b> {error}</span></div>}
      {!error && postsQ.status === "ready" && postsQ.stale && (
        <div className="banner"><Icon name="warn" /><span><b>Notion couldn't refresh the posts.</b> Showing the last list; reload the page if this stays. ({postsQ.stale})</span></div>
      )}
      <main>
        <div className="screen" key={screen}>
          {loading ? (
            <div className="empty" style={{ paddingTop: 80 }}><span className="spin" /></div>
          ) : screen === "write" ? (
            <Write
              now={now}
              post={post}
              text={shownText}
              intendedAt={cur.intendedAt}
              signal={signal}
              cut={cutRow}
              drafts={drafts}
              queued={queued}
              failed={failed}
              saving={saving}
              view={view}
              slot={slot}
              fresh={fresh}
              panel={panel}
              textareaRef={textareaRef}
              onText={onText}
              onOpen={open}
              onNew={() => newPost()}
              onNext={sendNext}
              onPostNow={postNow}
              onPick={() => setLayer("picker")}
              onMedia={() => void media()}
              onView={setView}
              onUndo={() => void act("unschedule")}
              onUnschedule={() => {
                void act("unschedule")
                toast("Taking it out of the queue · back to draft")
              }}
              onRetry={() => void act("retry")}
              editing={editingNow}
              onEdit={startEdit}
              onCommitEdit={() => void commitEdit()}
              onCancelEdit={cancelEdit}
              onDelete={(p) => void deletePost(p)}
              onWeek={() => go("week")}
              onPublished={() => go("published")}
              onTogglePanel={signal || cut ? () => setPanelHidden((h) => !h) : null}
            />
          ) : screen === "inbox" ? (
            <Inbox
              now={now}
              signals={signals}
              postsOf={postsOfSignal}
              onCapture={capture}
              onWrite={(sid) => newPost({ signalId: sid })}
              onArchive={archive}
              onOpen={open}
              cuts={cuts}
              cutsError={cutsQ.status === "error" ? cutsQ.message : null}
              cutsTruncated={cutsQ.status === "ready" && Boolean(cutsQ.truncated)}
              usedCuts={usedCuts}
              postsOfCut={postsOfCut}
              onWriteCut={writeFromCut}
            />
          ) : screen === "week" ? (
            <Week
              now={now}
              posts={posts}
              drafts={drafts}
              signals={sigByKey}
              onOpen={open}
              onFill={(at) => {
                newPost({ intendedAt: at })
                toast(`Writing into ${relShort(at, now)}`)
              }}
              onRetry={(p) => void act("retry", p)}
              onReschedule={(p) => {
                open(p.key)
                setLayer("picker")
              }}
              onApplyMoves={async (moves) => {
                // One reschedule request per moved post, each to an exact time (GLOSSARY: Move).
                // Each row is read fresh right before its write (another request may have landed
                // meanwhile); a row that changed is skipped, a failed read keeps the move staged.
                // Notion has no compare-and-swap, so this narrows the race to read → write.
                const failed: Moves = []
                const skipped: Moves = []
                for (const m of moves) {
                  const ref = refOf(m.key)
                  try {
                    if (!ref) throw new Error("row not loaded")
                    const fresh = await ref.get()
                    if (fresh.status !== "success") throw new Error(fresh.error.message)
                    const { dropped } = stillValid([m], [toPost(ref, fresh.data)], new Date())
                    if (dropped[0]) {
                      skipped.push(m)
                      toast(`Skipped a move: ${dropped[0].why.toLowerCase()}`)
                      continue
                    }
                    await requestAction(ref, "reschedule", { kind: "exact", at: m.to })
                  } catch {
                    failed.push(m)
                  }
                }
                return { failed, skipped }
              }}
              onNote={(msg) => toast(msg)}
            />
          ) : (
            <Published now={now} posts={posts} signals={sigByKey} />
          )}
        </div>
      </main>
      {layer === "picker" && (
        <Picker
          now={now}
          start={post?.scheduledFor ?? cur.intendedAt ?? slot}
          taken={taken.filter((t) => !post || post.scheduledFor !== t)}
          moving={post?.status === "scheduled"}
          onClose={() => setLayer(null)}
          onConfirm={(at) => {
            setLayer(null)
            void send({ kind: "exact", at })
          }}
        />
      )}
      {layer === "sheet" && <Sheet onClose={() => setLayer(null)} />}
      <div className="toasts">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <span>{t.msg}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.act()
                  setToasts((x) => x.filter((y) => y.id !== t.id))
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Sheet({ onClose }: { onClose: () => void }) {
  const k = (a: string, b: string) => (
    <div className="kr" key={a}>
      <span>{a}</span>
      <span>{b.split(" ").map((x) => <kbd key={x}>{x}</kbd>)}</span>
    </div>
  )
  return (
    <div className="layer">
      <div className="scrim dim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="Shortcuts">
        <h3>Keyboard</h3>
        <div className="cols">
          <div><h5>Anywhere</h5>{k("Inbox · Write · Week · Published", "1 2 3 4")}{k("New blank post", "N")}{k("Capture a signal", "I")}{k("This sheet", "?")}{k("Close / leave the text", "Esc")}</div>
          <div><h5>Write</h5>{k("Schedule into next slot", "⌘ ↵")}{k("Pick a day and time", "⌘ ⇧ ↵")}{k("Add media", "M")}{k("Show / hide signal panel", "S")}{k("Desktop / mobile fold", "D")}{k("Back into the text · edit a queued post", "E")}{k("Undo the last schedule", "⌘ Z")}</div>
          <div><h5>Inbox</h5>{k("Move through the list", "↑ ↓")}{k("Write from it", "↵")}{k("Capture and write", "⌘ ↵")}{k("Archive a signal", "A")}</div>
          <div><h5>Week</h5>{k("Previous / next week", "← →")}{k("This week", "T")}</div>
        </div>
      </div>
    </div>
  )
}

export { hook }
