// npm run exporter [-- --once] [-- --minutes 60]
// Turns "Requested" documents into PDFs. A custom block can't download or upload files itself, so the block
// marks the row and this script, running on your computer with your own `ntn` login, builds the PDF from that
// row with the same layout the preview uses, uploads it through the Notion Files API and attaches it.
// Stops by itself after an hour unless you pass --minutes.
import { readFileSync } from "node:fs"
import { buildModel, fingerprint, invoiceTotals, pdfFileName, type ClauseRow, type DocRow, type DocumentModel, type LineRow } from "../src/shared/model.ts"
import { fromHundredths } from "../src/shared/money.ts"
import { renderPdf } from "../src/shared/pdf.ts"
import { SOURCES, type Plain } from "../src/shared/schema.ts"
import { api, ntn, properties, queryAll, readIds, ROOT, toPlain, type ApiPage } from "./lib/notion.ts"

const font = (name: string) => new Uint8Array(readFileSync(new URL(`fonts/${name}.ttf`, ROOT)))
const fonts = { display: font("Display"), sans: font("Sans"), bold: font("SansBold"), serif: font("Serif") }
const { dataSources } = readIds()
const PDF = SOURCES.documents.properties.pdf.name
const STATUS = SOURCES.documents.properties.pdfStatus.name
const log = (text: string) => console.log(`${new Date().toLocaleTimeString()} ${text}`)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const write = (id: string, values: Record<string, Plain>, extra: Record<string, unknown> = {}) =>
  api("PATCH", `v1/pages/${id}`, { properties: { ...properties("documents", values), ...extra } })

async function readModel(id: string): Promise<{ doc: Record<string, Plain>; model: DocumentModel }> {
  const related = (property: string) => ({ property, relation: { contains: id } })
  const [page, lines, clauses] = await Promise.all([
    api<ApiPage>("GET", `v1/pages/${id}`),
    queryAll(dataSources.lines, related(SOURCES.lines.properties.document.name)),
    queryAll(dataSources.clauses, related(SOURCES.clauses.properties.document.name)),
  ])
  const doc = toPlain("documents", page)
  return {
    doc,
    model: buildModel(doc as unknown as DocRow, lines.map((r) => toPlain("lines", r) as unknown as LineRow), clauses.map((r) => toPlain("clauses", r) as unknown as ClauseRow)),
  }
}

async function exportDocument(id: string): Promise<void> {
  const started = Date.now()
  await write(id, { pdfStatus: "Building", pdfNote: "" })
  // The block sends the fingerprint of the preview it showed. Wait until the rows say the same.
  let { doc, model } = await readModel(id)
  for (let i = 0; doc.pdfRequest && fingerprint(model) !== doc.pdfRequest; i++) {
    if (i === 5) throw new Error("The saved rows don't match the preview that was exported. Export again.")
    await sleep(1000)
    ;({ doc, model } = await readModel(id))
  }
  const version = fingerprint(model)
  const bytes = await renderPdf(model, fonts)
  const name = pdfFileName(model)
  const upload = JSON.parse(await ntn(["files", "create", "--filename", name, "--content-type", "application/pdf", "--json"], bytes))
  // A newer request may have come in while this one was being built; leave that one to the next round.
  const latest = toPlain("documents", await api<ApiPage>("GET", `v1/pages/${id}`))
  if (latest.pdfRequest !== doc.pdfRequest) return log(`${name}: newer request, building again`)
  const sums = model.kind === "invoice" ? invoiceTotals(model) : null
  await write(id, {
    pdfStatus: "Ready", pdfVersion: version,
    ...(sums ? { net: fromHundredths(sums.net), tax: fromHundredths(sums.tax), total: fromHundredths(sums.total) } : {}),
  }, { [PDF]: { files: [{ type: "file_upload", file_upload: { id: upload.id }, name }] } })
  log(`${name}: ready, ${bytes.length} bytes, ${((Date.now() - started) / 1000).toFixed(1)} s`)
}

const once = process.argv.includes("--once")
const minutesAt = process.argv.indexOf("--minutes")
const until = Date.now() + (minutesAt > 0 ? Number(process.argv[minutesAt + 1]) : 60) * 60_000
log(once ? "checking once" : `waiting for exports until ${new Date(until).toLocaleTimeString()}`)
do {
  try {
    // "Building" is included so an export interrupted halfway is picked up again.
    const open = await queryAll(dataSources.documents, { or: ["Requested", "Building"].map((equals) => ({ property: STATUS, select: { equals } })) })
    for (const row of open) {
      await exportDocument(row.id).catch(async (e: Error) => {
        log(`failed: ${e.message}`)
        await write(row.id, { pdfStatus: "Failed", pdfNote: e.message.slice(0, 300) })
      })
    }
  } catch (e) {
    log(`Notion didn't answer, trying again: ${(e as Error).message.slice(0, 160)}`)
  }
  if (!once) await sleep(1000)
} while (!once && Date.now() < until)
