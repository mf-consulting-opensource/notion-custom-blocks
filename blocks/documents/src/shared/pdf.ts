import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb, type PDFFont } from "pdf-lib"
import { layout, PAGE, type FontKey } from "./layout.ts"
import { pdfFileName, type DocumentModel } from "./model.ts"

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Paints the shared layout into a PDF. `fonts` are the TTF bytes the preview also uses. */
export async function renderPdf(model: DocumentModel, fonts: Record<FontKey, Uint8Array>): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(pdfFileName(model).replace(/\.pdf$/, ""))
  pdf.setSubject(model.kind === "contract" ? "Agreement" : "Invoice")
  const embedded = {} as Record<FontKey, PDFFont>
  for (const key of Object.keys(fonts) as FontKey[]) {
    // Ligatures and kerning off: the layout measures plain advance widths.
    embedded[key] = await pdf.embedFont(fonts[key], { subset: true, features: { liga: false, clig: false, calt: false, kern: false } })
  }
  for (const page of layout(model)) {
    const p = pdf.addPage([PAGE.width, PAGE.height])
    // Without a painted sheet, some viewers show the page on their own grey or dark background.
    p.drawRectangle({ x: 0, y: 0, width: PAGE.width, height: PAGE.height, color: rgb(1, 1, 1) })
    for (const op of page.ops) {
      if (op.t === "rect") p.drawRectangle({ x: op.x, y: PAGE.height - op.y - op.h, width: op.w, height: op.h, color: color(op.color) })
      else if (op.text) p.drawText(op.text, { x: op.x, y: PAGE.height - op.y, size: op.size, font: embedded[op.font], color: color(op.color) })
    }
  }
  return pdf.save()
}
