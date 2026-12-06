// Sample rows for `npm run seed`. Everyone and everything in here is made up.
import type { ClauseRow, DocRow, LineRow } from "../src/shared/model.ts"

type Seed = { doc: Omit<DocRow, "id">; lines: Omit<LineRow, "id" | "position">[]; clauses: Omit<ClauseRow, "id" | "position">[] }

const foxglove = { provider: "Foxglove Stage Lighting", providerAddress: "Pier 9, Old Ropeworks\n20999 Nordhaven\nhello@foxglove.example" }
const blank = { dueDate: "", startDate: "", endDate: "", taxRate: null, fee: null, paymentDays: null, noticeDays: null, place: "", terms: "" }

export const SEED: Seed[] = [
  {
    doc: {
      ...blank, ...foxglove, title: "Harbour Lane Theatre, winter season", type: "Invoice", number: "INV-2026-041",
      client: "Harbour Lane Theatre", clientAddress: "Accounts office\n3 Harbour Lane\n20998 Nordhaven", currency: "EUR",
      issueDate: "2026-12-08", dueDate: "2026-12-22", taxRate: 19,
      terms: "Please quote the invoice number with your payment. Hired fixtures remain the property of Foxglove Stage Lighting.",
    },
    lines: [
      { item: "Lighting design, Acts I to III", quantity: 18, unit: "hours", unitPrice: 95 },
      { item: "LED fixture hire", quantity: 24, unit: "units", unitPrice: 38.5 },
      { item: "Rigging crew", quantity: 3, unit: "days", unitPrice: 640 },
      { item: "Programming and focus session", quantity: 2, unit: "nights", unitPrice: 480 },
    ],
    clauses: [],
  },
  {
    doc: {
      ...blank, ...foxglove, title: "Tidewater Museum, gallery relight", type: "Invoice", number: "INV-2026-042",
      client: "Tidewater Museum", clientAddress: "Exhibitions team\n12 Saltmarket\n20997 Nordhaven", currency: "EUR",
      issueDate: "2026-12-10", dueDate: "2027-01-09", taxRate: 19,
      terms: "Please quote the invoice number with your payment.",
    },
    lines: [
      { item: "Gallery survey and light readings", quantity: 6.5, unit: "hours", unitPrice: 88.75 },
      { item: "Track spotlights, warm white", quantity: 42, unit: "units", unitPrice: 64.9 },
      { item: "Installation", quantity: 2, unit: "days", unitPrice: 590 },
    ],
    clauses: [],
  },
  {
    doc: {
      ...blank, ...foxglove, title: "Stage lighting services agreement", type: "Contract", number: "AGR-2026-007",
      client: "Harbour Lane Theatre", clientAddress: "General manager\n3 Harbour Lane\n20998 Nordhaven", currency: "EUR",
      issueDate: "2026-12-08", startDate: "2027-01-11", endDate: "2027-06-30", fee: 18500, paymentDays: 14, noticeDays: 30, place: "Nordhaven",
    },
    lines: [],
    clauses: [
      { title: "Services", included: true, text: "{{provider}} will design, install and operate stage lighting for the spring season of {{client}}. The work covers one design per production, one focus session before each opening night, and an operator for every performance." },
      { title: "Term", included: true, text: "This agreement starts on {{start_date}} and ends on {{end_date}}. It does not renew by itself. Both parties can agree an extension in writing." },
      { title: "Fee and payment", included: true, text: "{{client}} pays {{provider}} a fixed fee of {{fee}} plus VAT for the full term. The fee is invoiced in equal monthly parts. Each invoice is payable within {{payment_days}} days of its date." },
      { title: "Equipment", included: true, text: "Fixtures, cables and control desks supplied by {{provider}} remain its property. {{client}} keeps them in a dry, locked space and reports any damage on the next working day." },
      { title: "Access and safety", included: true, text: "{{client}} gives the lighting crew access to the stage for at least six hours before each focus session. Both parties follow the house safety rules. The crew may stop work when a rig is unsafe." },
      { title: "Changes to the programme", included: true, text: "If a production is added or moved, {{client}} tells {{provider}} as early as possible. Extra productions are quoted separately and start once the quote is accepted in writing." },
      { title: "Cancelled performances", included: false, text: "A performance cancelled less than 48 hours before curtain is charged in full. Earlier cancellations are credited against the next monthly invoice." },
      { title: "Ending the agreement", included: true, text: "Either party can end this agreement with {{notice_days}} days' written notice. Work completed up to that date is paid in proportion to the fixed fee." },
      { title: "Governing law", included: true, text: "The courts of {{place}} are responsible for disputes under this sample agreement." },
    ],
  },
]

export const seedRows = () => SEED.map((s, d) => ({
  doc: { ...s.doc, id: `doc-${d + 1}` } as DocRow,
  lines: s.lines.map((l, i) => ({ ...l, id: `line-${d + 1}-${i + 1}`, position: i + 1 })) as LineRow[],
  clauses: s.clauses.map((c, i) => ({ ...c, id: `clause-${d + 1}-${i + 1}`, position: i + 1 })) as ClauseRow[],
}))
