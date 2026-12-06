// Mentions in Write: the editor's colouring of @Names, the @-autocomplete, the
// "Add mention" form and the unregistered-name hint. All rules live in
// lib/mentions.ts; this file only renders them. The registry is
// Mentions (useMentions); people are added as rows in the Mentions database.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { mentionAt, organizationUrn, parseLinkedInUrl, suggest, type CopyMark, type MentionEntity } from "./lib/mentions.ts"
import { addMention } from "./data.ts"

/** A slice of the copy (starting at copy index `from`) with its @Names coloured. Colour only: widths must match the textarea. */
export function MarkedText({ text, from, marks }: { text: string; from: number; marks: CopyMark[] }): ReactNode {
  const to = from + text.length
  const inside = marks.filter((m) => m.end > from && m.start < to)
  if (!inside.length) return text
  const out: ReactNode[] = []
  let i = from
  for (const m of inside) {
    const s = Math.max(m.start, from)
    const e = Math.min(m.end, to)
    if (s > i) out.push(text.slice(i - from, s - from))
    out.push(
      <span key={s} className={m.entity ? "mention" : "mention unreg"}>
        {text.slice(s - from, e - from)}
      </span>,
    )
    i = e
  }
  if (i < to) out.push(text.slice(i - from))
  return out
}

/** Amber hint under the editor: @Names that aren't registered post as plain names. */
export function UnregisteredHint({ marks, text, onAdd }: { marks: CopyMark[]; text: string; onAdd: (name: string) => void }) {
  const words = [...new Set(marks.filter((m) => !m.entity).map((m) => text.slice(m.start + 1, m.end)))]
  if (!words.length) return null
  return (
    <div className="hint mention-hint">
      <b>{words.map((w) => `@${w}`).join(", ")} {words.length === 1 ? "isn't" : "aren't"} in Mentions.</b> {words.length === 1 ? "It posts" : "They post"} as plain text without the @.{" "}
      {words.map((w) => (
        <button key={w} className="linkish" onClick={() => onAdd(w)}>Add {w}</button>
      ))}
    </div>
  )
}

type PickerProps = {
  text: string
  registry: MentionEntity[]
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  onText: (v: string) => void
  /** Set by the hint to open the Add form for a name; the picker clears it when the form closes. */
  adding: string | null
  onAdding: (name: string | null) => void
}

/** The @-autocomplete under the line being typed. Lives inside `.tw`; "Add mention…" opens AddMention via onAdding. */
export function MentionPicker({ text, registry, textareaRef, onText, adding, onAdding }: PickerProps) {
  const [caret, setCaret] = useState<number | null>(null)
  const [dismissed, setDismissed] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const [top, setTop] = useState(0)
  const measure = useRef<HTMLDivElement>(null)

  const q = caret === null ? null : mentionAt(text, caret)
  const candidates = q ? suggest(q.query, registry, 6) : []
  // Open while a name is being typed: not after a space just typed (the mention is done, or a
  // multi-word name continues), and not past a space once nothing matches (it's prose now).
  const typingName = Boolean(q) && !/\s$/.test(q!.query) && (candidates.length > 0 || !/\s/.test(q!.query))
  const open = typingName && q!.start !== dismissed && adding === null
  const items = open ? candidates : []
  const options = open ? items.length + 1 : 0 // + "Add mention…"

  // Track the caret (and focus) on the textarea itself, so Write.tsx needs no wiring for it.
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    const sync = () => setCaret(document.activeElement === ta && ta.selectionStart === ta.selectionEnd ? ta.selectionStart : null)
    const blur = () => setCaret(null)
    const evs = ["input", "keyup", "click", "select", "focus"] as const
    for (const e of evs) ta.addEventListener(e, sync)
    ta.addEventListener("blur", blur)
    return () => {
      for (const e of evs) ta.removeEventListener(e, sync)
      ta.removeEventListener("blur", blur)
    }
  }, [textareaRef])

  useEffect(() => setActive(0), [q?.start, q?.query])
  // A new @ re-opens the list after Esc.
  useEffect(() => {
    if (dismissed !== null && q?.start !== dismissed) setDismissed(null)
  }, [q?.start, dismissed])

  useLayoutEffect(() => {
    if (!open || !measure.current) return
    measure.current.textContent = `${text.slice(0, q!.start)}@`
    setTop(measure.current.offsetHeight)
  }, [open, text, q?.start])

  const insert = (e: MentionEntity) => {
    if (!q || caret === null) return
    const before = text.slice(0, q.start)
    const after = text.slice(caret)
    // A space after the name unless one (or punctuation) already follows; the caret lands after it either way.
    const space = /^[ .,;:!?)'’]/.test(after) ? "" : " "
    const next = `${before}@${e.name}${space}${after}`
    const at = before.length + 1 + e.name.length + (space || after.startsWith(" ") ? 1 : 0)
    onText(next)
    requestAnimationFrame(() => {
      const ta = textareaRef.current
      if (!ta) return
      ta.focus()
      ta.setSelectionRange(at, at)
      setCaret(at)
    })
  }
  const choose = (i: number) => {
    if (i < items.length) insert(items[i]!)
    else onAdding(q?.query ?? "")
  }

  useEffect(() => {
    const ta = textareaRef.current
    if (!ta || !open) return
    const key = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") setActive((a) => (a + (ev.key === "ArrowDown" ? 1 : options - 1)) % options)
      else if (ev.key === "Enter" || ev.key === "Tab") choose(active)
      else if (ev.key === "Escape") setDismissed(q!.start)
      else return
      ev.preventDefault()
      ev.stopPropagation()
    }
    ta.addEventListener("keydown", key)
    return () => ta.removeEventListener("keydown", key)
  })

  return (
    <>
      <div className="measure" ref={measure} aria-hidden="true" />
      {open && (
        <div className="mpick" style={{ top }} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {items.map((e, i) => (
            <button key={e.urn} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseEnter={() => setActive(i)} onClick={() => choose(i)}>
              <span className="nm">{e.name}</span>
              <span className="kd">{e.kind === "person" ? "Person" : "Organization"}</span>
            </button>
          ))}
          {!items.length && <div className="empty">{registry.length ? `No one called “${q!.query}” yet` : "No mentions yet"}</div>}
          <button role="option" aria-selected={active === items.length} className={`add ${active === items.length ? "on" : ""}`} onMouseEnter={() => setActive(items.length)} onClick={() => choose(items.length)}>
            Add mention…
          </button>
        </div>
      )}
    </>
  )
}

/** Organizations by hand (URL + number); people only as rows added to Mentions. In the card's flow, under the hint. */
export function AddMention({ name: initial, registry, onClose }: { name: string; registry: MentionEntity[]; onClose: () => void }) {
  const [name, setName] = useState(initial)
  const [link, setLink] = useState("")
  const [number, setNumber] = useState("")
  const [state, setState] = useState<{ kind: "idle" } | { kind: "saving" } | { kind: "error"; msg: string }>({ kind: "idle" })
  const box = useRef<HTMLDivElement>(null)
  const page = parseLinkedInUrl(link)
  const urn = organizationUrn(number) ?? (page?.kind === "organization" ? organizationUrn(link) : null)
  const clash = registry.find((e) => e.name === name.trim())
  // A publisher needs the page link and vanity name with every mention, so the company URL is required.
  const canSave = Boolean(name.trim()) && page?.kind === "organization" && urn !== null && !clash && state.kind !== "saving"

  const save = async () => {
    if (!canSave || !urn) return
    setState({ kind: "saving" })
    try {
      await addMention({ name: name.trim(), kind: "organization", urn, url: page!.url })
      onClose()
    } catch (err) {
      setState({ kind: "error", msg: (err as Error).message })
    }
  }
  // Keep the whole form, status included, in view (above the sticky dock).
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [state.kind, page?.kind])

  return (
    <div className="madd" ref={box} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="hd">
        <b>Add mention</b>
        <button className="ib" onClick={onClose} aria-label="Close">×</button>
      </div>
      <label>
        Name, exactly as LinkedIn shows it
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Larkmoor Studio" />
      </label>
      {clash && <div className="err">“{clash.name}” is already in Mentions.</div>}
      <label>
        LinkedIn page
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="The organization's page link" />
      </label>
      {page?.kind === "person" ? (
        <p className="tip">
          People can't be added from their profile link: LinkedIn gives a person's ID only to publishing tools. Add them as a row in Mentions (Kind: Person) with their URN, <code>urn:li:person:…</code>.
        </p>
      ) : (
        <>
          <label>
            Company number
            <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="The number in its “See all employees” link" />
          </label>
          <p className="tip">On the company page, click <b>See all N employees</b> and paste that link (or the number in it).</p>
        </>
      )}
      {state.kind === "error" && <div className="err">Couldn't save: {state.msg}</div>}
      <div className="ft">
        <span className="sp" />
        {page?.kind !== "person" && (
          <button className="btn sm primary" disabled={!canSave} onClick={() => void save()}>{state.kind === "saving" ? "Saving…" : "Add"}</button>
        )}
      </div>
    </div>
  )
}
