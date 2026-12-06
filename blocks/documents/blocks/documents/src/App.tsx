import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { buildModel, fingerprint, invoiceTotals, pdfFileName, VARIABLES, type ClauseRow, type DocRow, type LineRow } from "../../../src/shared/model.ts"
import { formatHundredths, formatMoney, fromHundredths, lineAmount, toHundredths } from "../../../src/shared/money.ts"
import type { PdfStatus, Plain, SourceKey } from "../../../src/shared/schema.ts"
import { Draft, nextNumber, type Row } from "./draft.ts"
import { Field, NumberInput, Stepper, TextField } from "./fields.tsx"
import { BlankPaper, Paper } from "./Paper.tsx"
import { useStore, type Rows } from "./store.ts"

const SAVE_AFTER_MS = 450
const seenParts = new Map<string, Rows>()
// The live query keeps delivering a row for a while after it was archived, so removed rows are hidden here.
const removed = new Set<string>()
const TYPES = ["Invoice", "Contract"] as const
const text = (v: Plain | undefined) => (typeof v === "string" ? v : "")
const num = (v: Plain | undefined) => (typeof v === "number" ? v : null)

export function App() {
  const documents = useStore().useDocuments()
  const [type, setType] = useState<(typeof TYPES)[number]>("Invoice")
  const [picked, setPicked] = useState<Record<string, string>>({})

  if (documents.status === "loading") return <Notice title="Opening your documents" busy />
  if (documents.status === "error") return <Notice title="The documents didn't load">{documents.message} Reload the page to try again.</Notice>

  const ofType = documents.rows.filter((r) => (r.type === "Contract" ? "Contract" : "Invoice") === type)
  const current = ofType.find((r) => r.id === picked[type]) ?? ofType[0]
  return (
    <div className="app" data-type={type}>
      <div className="tabs" role="tablist" aria-label="Document type">
        {TYPES.map((t) => <button key={t} type="button" role="tab" aria-selected={t === type} onClick={() => setType(t)}>{t}</button>)}
      </div>
      {current
        ? <Editor key={current.id} row={current} siblings={ofType} numbers={documents.rows.map((r) => text(r.number))} onPick={(id) => setPicked((p) => ({ ...p, [type]: id }))} />
        : <div className="sheet"><Notice title={`No ${type.toLowerCase()} yet`}>Add a row with the type {type} to the Documents database below.</Notice></div>}
    </div>
  )
}

function Notice({ title, children, busy }: { title: string; children?: React.ReactNode; busy?: boolean }) {
  return <div className="notice" role={busy ? "status" : "alert"}><strong>{title}</strong>{children && <p>{children}</p>}</div>
}

function Editor({ row, siblings, numbers, onPick }: { row: Row; siblings: Row[]; numbers: string[]; onPick(id: string): void }) {
  const store = useStore()
  const isContract = row.type === "Contract"
  const partSource: "lines" | "clauses" = isContract ? "clauses" : "lines"
  // Rows seen before show at once when you come back to a document; the live query then takes over.
  const live = store.useParts(partSource, row.id)
  const parts = live.status === "loading" ? (seenParts.get(row.id) ?? live) : live
  useEffect(() => { if (live.status === "ready") seenParts.set(row.id, live) })
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const draft = useRef(new Draft()).current
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [copying, setCopying] = useState(false)
  const [tab, setTab] = useState(0)

  const serverParts = parts.status === "ready" ? parts.rows.filter((r) => !removed.has(r.id)) : []
  const now = Date.now()
  draft.prune("documents", [row], now)
  draft.prune(partSource, serverParts, now)
  const doc = draft.apply("documents", row)
  const rows = serverParts.map((r) => draft.apply(partSource, r))
  const model = useMemo(
    () => buildModel(doc as unknown as DocRow, isContract ? [] : (rows as unknown as LineRow[]), isContract ? (rows as unknown as ClauseRow[]) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify([doc, rows])],
  )
  const version = fingerprint(model)

  // The save loop reads the latest render through this, not through a stale closure.
  const latest = useRef({ doc, rows, model, version })
  latest.current = { doc, rows, model, version }

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const running = useRef<Promise<boolean> | null>(null)

  const addTotals = useCallback(() => {
    const { doc, rows, model } = latest.current
    if (model.kind !== "invoice") return
    const sums = invoiceTotals(model)
    for (const [key, cents] of [["net", sums.net], ["tax", sums.tax], ["total", sums.total]] as const)
      if (toHundredths(num(doc[key])) !== cents) draft.set("documents", doc.id, key, fromHundredths(cents))
    for (const l of rows) {
      const cents = lineAmount(toHundredths(num(l.quantity)) ?? 0, toHundredths(num(l.unitPrice)) ?? 0)
      if (toHundredths(num(l.amount)) !== cents) draft.set("lines", l.id, "amount", fromHundredths(cents))
    }
  }, [draft])

  /** Writes until nothing is left unsaved. False if Notion refused something. */
  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    running.current ??= (async () => {
      let fine = true
      addTotals()
      while (fine && draft.dirty) {
        const updates = draft.take()
        redraw()
        const results = await Promise.all(updates.map(async (u) => {
          const r = await store.update(u.source, u.id, u.values).catch((e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : "Unknown error" }))
          draft.settle(u, r.ok, Date.now())
          return r
        }))
        const failed = results.find((r) => !r.ok)
        fine = !failed
        setError(failed && !failed.ok ? `Not saved: ${failed.message}` : null)
        redraw()
        await new Promise((r) => setTimeout(r, 0))
        if (fine && draft.dirty) addTotals()
      }
      return fine
    })().finally(() => { running.current = null; redraw() })
    return running.current
  }, [addTotals, draft, store])

  const edit = useCallback((source: SourceKey, id: string, key: string, value: Plain) => {
    draft.set(source, id, key, value)
    redraw()
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS)
  }, [draft, save])

  // After a line is gone from the render, the totals saved on the document follow.
  const totalsDue = useRef(false)
  useEffect(() => {
    if (!totalsDue.current) return
    totalsDue.current = false
    void save()
  })

  // Leaving the document (other tab, other document, navigation) must not drop the last keystrokes.
  useEffect(() => {
    const flush = () => { if (draft.dirty) void save() }
    document.addEventListener("visibilitychange", flush)
    return () => { document.removeEventListener("visibilitychange", flush); flush() }
  }, [draft, save])

  const set = (key: string) => (value: Plain) => edit("documents", row.id, key, value)
  const problem = (r: { ok: boolean; message?: string }) => { if (!r.ok) setError(r.message ?? "That didn't work.") }

  const incomplete = parts.status === "ready" && parts.more
  const status = (text(doc.pdfStatus) || "Not exported") as PdfStatus
  const waiting = status === "Requested" || status === "Building"
  const current = status === "Ready" && doc.pdfVersion === version

  async function exportPdf() {
    setExporting(true)
    setError(null)
    try {
      if (!(await save())) return
      await new Promise((r) => setTimeout(r, 0))
      const { version } = latest.current
      const r = await store.update("documents", row.id, { pdfStatus: "Requested", pdfRequest: version, pdfNote: "" })
      if (!r.ok) setError(`Export didn't start: ${r.message}`)
    } finally { setExporting(false) }
  }

  async function addPart() {
    const position = Math.max(0, ...rows.map((r) => num(r.position) ?? 0)) + 1
    problem(await store.create(partSource, isContract
      ? { title: "New clause", text: "", included: true, position, document: row.id }
      : { item: "New item", quantity: 1, unit: "", unitPrice: 0, amount: 0, position, document: row.id }))
  }

  async function removeLine(id: string) {
    if (!(await save())) return
    const r = await store.remove("lines", id)
    if (!r.ok) return problem(r)
    removed.add(id)
    totalsDue.current = true
    redraw()
  }

  async function duplicate() {
    setCopying(true)
    try {
      if (!(await save())) return
      const { doc, rows } = latest.current
      const { id: _id, pdfVersion: _v, pdfRequest: _r, pdfNote: _n, ...values } = doc
      const made = await store.create("documents", { ...values, number: nextNumber(text(doc.number), numbers), pdfStatus: "Not exported" })
      if (!made.ok) return setError(`Copy failed: ${made.message}`)
      let missing = 0
      for (const { id: _part, ...part } of rows) if (!(await store.create(partSource, { ...part, document: made.value })).ok) missing++
      if (missing) setError(`The copy is missing ${missing} of ${rows.length} ${isContract ? "clauses" : "items"}. Delete it in the database and try again.`)
      else onPick(made.value)
    } finally { setCopying(false) }
  }

  const tabs = isContract ? ["Terms", "Clauses", "Parties"] : ["Items", "Parties", "Dates and terms"]
  const saveText = error ? "Not saved" : draft.saving || draft.dirty ? "Saving" : "Saved in Notion"

  return (
    <div className="sheet">
      <header className="bar">
        <div className="which">
          <select aria-label="Document" value={row.id} onChange={(e) => onPick(e.target.value)}>
            {siblings.map((s) => <option key={s.id} value={s.id}>{text(s.number)}{isContract ? "" : `, ${text(s.client)}`}</option>)}
          </select>
          <button type="button" className="quiet" onClick={() => void duplicate()} disabled={copying || parts.status !== "ready"}>{copying ? "Copying" : "Duplicate"}</button>
        </div>
        <span className="save" data-state={error ? "error" : draft.saving || draft.dirty ? "busy" : "ok"} role="status">{saveText}</span>
        <button type="button" className="primary" onClick={() => void exportPdf()} disabled={exporting || waiting || parts.status !== "ready" || incomplete}>
          {exporting || waiting ? "Making PDF" : "Export PDF"}
        </button>
      </header>

      {error && <div className="alert" role="alert"><span>{error}</span><button type="button" onClick={() => { setError(null); void save() }}>{draft.dirty ? "Save again" : "Dismiss"}</button></div>}
      {incomplete && <div className="alert" role="alert"><span>This document has more than 999 rows. The total would be incomplete, so export is off.</span></div>}

      <div className="split">
        <section className="edit" aria-label="Draft">
          <div className="subtabs" role="tablist" aria-label="Draft sections">
            {tabs.map((t, i) => <button key={t} type="button" role="tab" aria-selected={i === tab} onClick={() => setTab(i)}>{t}</button>)}
          </div>
          <div className="pane">
            {parts.status === "loading" && <Notice title="Loading" busy />}
            {parts.status === "error" && <Notice title="The rows didn't load">{parts.message}</Notice>}

            {!isContract && tab === 0 && parts.status === "ready" && (
              <>
                <ul className="lines">
                  {rows.map((l) => (
                    <li key={l.id}>
                      <div className="line-top">
                        <input aria-label="Item" value={text(l.item)} onChange={(e) => edit("lines", l.id, "item", e.target.value)} />
                        <button type="button" className="remove" aria-label={`Remove ${text(l.item)}`} onClick={() => void removeLine(l.id)}><svg viewBox="0 0 16 16" aria-hidden><path d="M4 4l8 8M12 4l-8 8" /></svg></button>
                      </div>
                      <div className="line-figures">
                        <Stepper label={`Quantity of ${text(l.item)}`} value={num(l.quantity)} max={99999.99} onChange={(v) => edit("lines", l.id, "quantity", v)} />
                        <input className="unit" aria-label="Unit" maxLength={8} value={text(l.unit)} onChange={(e) => edit("lines", l.id, "unit", e.target.value)} />
                        <span className="times" aria-hidden>×</span>
                        <NumberInput label={`Unit price of ${text(l.item)}`} value={num(l.unitPrice)} min={-999999.99} max={999999.99} money={model.currency} onChange={(v) => edit("lines", l.id, "unitPrice", v)} />
                        <output>{formatMoney(lineAmount(toHundredths(num(l.quantity)) ?? 0, toHundredths(num(l.unitPrice)) ?? 0), model.currency)}</output>
                      </div>
                    </li>
                  ))}
                </ul>
                <button type="button" className="add" onClick={() => void addPart()}>Add item</button>
              </>
            )}
            {!isContract && tab === 2 && (
              <div className="grid">
                <TextField label="Invoice number" value={text(doc.number)} onChange={set("number")} />
                <Field label="Currency">{(id) => <select id={id} value={model.currency} onChange={(e) => set("currency")(e.target.value)}><option>EUR</option><option>USD</option><option>GBP</option></select>}</Field>
                <TextField label="Issued" type="date" value={text(doc.issueDate)} onChange={set("issueDate")} />
                <TextField label="Due" type="date" value={text(doc.dueDate)} onChange={set("dueDate")} />
                <Field label="VAT rate in percent">{(id) => <NumberInput id={id} value={num(doc.taxRate)} max={100} onChange={set("taxRate")} />}</Field>
                <TextField label="Terms" area={4} wide value={text(doc.terms)} onChange={set("terms")} />
              </div>
            )}
            {isContract && tab === 0 && (
              <div className="grid">
                <TextField label="Title" wide value={text(doc.title)} onChange={set("title")} />
                <Field label="Fixed fee">{(id) => <NumberInput id={id} value={num(doc.fee)} max={99999999.99} money={model.currency} onChange={set("fee")} />}</Field>
                <Field label="Payment, days">{(id) => <NumberInput id={id} value={num(doc.paymentDays)} max={365} whole onChange={set("paymentDays")} />}</Field>
                <TextField label="Starts" type="date" value={text(doc.startDate)} onChange={set("startDate")} />
                <TextField label="Ends" type="date" value={text(doc.endDate)} onChange={set("endDate")} />
                <Field label="Notice, days">{(id) => <NumberInput id={id} value={num(doc.noticeDays)} max={365} whole onChange={set("noticeDays")} />}</Field>
                <TextField label="Place of court" value={text(doc.place)} onChange={set("place")} />
                <TextField label="Agreement number" value={text(doc.number)} onChange={set("number")} />
                <TextField label="Dated" type="date" value={text(doc.issueDate)} onChange={set("issueDate")} />
              </div>
            )}
            {isContract && tab === 1 && parts.status === "ready" && (
              <>
                <ul className="clauses">{rows.map((c) => <Clause key={c.id} row={c} onEdit={(k, v) => edit("clauses", c.id, k, v)} />)}</ul>
                <button type="button" className="add" onClick={() => void addPart()}>Add clause</button>
              </>
            )}
            {tab === (isContract ? 2 : 1) && (
              <div className="grid">
                <TextField label={isContract ? "Provider" : "From"} wide value={text(doc.provider)} onChange={set("provider")} />
                <TextField label="Address" area={3} wide value={text(doc.providerAddress)} onChange={set("providerAddress")} />
                <TextField label={isContract ? "Client" : "Billed to"} wide value={text(doc.client)} onChange={set("client")} />
                <TextField label="Address" area={3} wide value={text(doc.clientAddress)} onChange={set("clientAddress")} />
              </div>
            )}
          </div>
          {model.kind === "invoice" && parts.status === "ready" && (
            <dl className="sum">
              <div><dt>Net</dt><dd>{formatMoney(invoiceTotals(model).net, model.currency)}</dd></div>
              <div><dt>VAT {formatHundredths(model.taxBp)}%</dt><dd>{formatMoney(invoiceTotals(model).tax, model.currency)}</dd></div>
              <div className="total"><dt>Total</dt><dd>{formatMoney(invoiceTotals(model).total, model.currency)}</dd></div>
            </dl>
          )}
        </section>

        <section className="desk" aria-label="Preview">
          <PdfSlip status={exporting ? "Requested" : status} current={current} name={pdfFileName(model)} note={text(doc.pdfNote)}
            onOpen={async () => problem(await store.openPdf(row.id))} onRow={async () => problem(await store.openRow(row.id))} />
          {parts.status === "ready" ? <Paper model={model} /> : <BlankPaper />}
        </section>
      </div>
    </div>
  )
}

function Clause({ row, onEdit }: { row: Row; onEdit(key: string, value: Plain): void }) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const insert = (name: string) => {
    const el = area.current
    const value = text(row.text)
    const at = el?.selectionStart ?? value.length
    onEdit("text", `${value.slice(0, at)}{{${name}}}${value.slice(el?.selectionEnd ?? at)}`)
    el?.focus()
  }
  return (
    <li data-off={row.included ? undefined : ""}>
      <div className="clause-top">
        <input type="checkbox" aria-label={`Include ${text(row.title)}`} checked={row.included === true} onChange={(e) => onEdit("included", e.target.checked)} />
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{text(row.title) || "Untitled clause"}<svg viewBox="0 0 16 16" aria-hidden><path d="M4 6l4 4 4-4" /></svg></button>
      </div>
      {open && (
        <div className="clause-body">
          <input aria-label="Clause title" value={text(row.title)} onChange={(e) => onEdit("title", e.target.value)} />
          <textarea ref={area} aria-label="Clause text" rows={6} value={text(row.text)} onChange={(e) => onEdit("text", e.target.value)} />
          <div className="vars" aria-label="Insert a value">{VARIABLES.map((v) => <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v)}>{v.replace("_", " ")}</button>)}</div>
        </div>
      )}
    </li>
  )
}

type SlipProps = { status: PdfStatus; current: boolean; name: string; note: string; onOpen(): void; onRow(): void }

function PdfSlip({ status, current, name, note, onOpen, onRow }: SlipProps) {
  const waiting = status === "Requested" || status === "Building"
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!waiting) return
    const t = setTimeout(() => setSlow(true), 20_000)
    return () => clearTimeout(t)
  }, [waiting])

  if (status === "Not exported") return <p className="slip empty">Live preview. Export makes a PDF of exactly this page and attaches it to the row.</p>
  if (waiting) {
    return (
      <p className="slip" role="status">
        <span className="spin" aria-hidden />
        <span>{slow ? "Still waiting. The PDF exporter doesn't seem to be running, the request stays on the row until it is." : status === "Building" ? `Building ${name}` : `Sending ${name} to the exporter`}</span>
      </p>
    )
  }
  if (status === "Failed") return <p className="slip bad" role="alert"><span><strong>The PDF wasn't made.</strong> {note || "Export again to retry."}</span></p>
  return (
    <div className={current ? "slip done" : "slip old"} role="status">
      <span className="file" aria-hidden>PDF</span>
      <span><strong>{name}</strong><br />{current ? "Attached to the row, matches this draft" : "The draft has changed since this PDF. Export again."}</span>
      <span className="slip-actions">
        <button type="button" onClick={onRow}>Show row</button>
        <button type="button" className="quiet" onClick={onOpen}>Open PDF</button>
      </span>
    </div>
  )
}
