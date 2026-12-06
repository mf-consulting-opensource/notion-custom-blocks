// node scripts/render-samples.ts <dir>   writes the seed documents as PDFs, without Notion.
import { readFileSync, writeFileSync } from "node:fs"
import { seedRows } from "../seed/seed.ts"
import { buildModel, pdfFileName } from "../src/shared/model.ts"
import { renderPdf } from "../src/shared/pdf.ts"
const f = (n: string) => new Uint8Array(readFileSync(new URL(`../fonts/${n}.ttf`, import.meta.url)))
const fonts = { display: f("Display"), sans: f("Sans"), bold: f("SansBold"), serif: f("Serif") }
for (const s of seedRows()) {
  const m = buildModel(s.doc, s.lines, s.clauses)
  writeFileSync(`${process.argv[2]}/${pdfFileName(m)}`, await renderPdf(m, fonts))
}
