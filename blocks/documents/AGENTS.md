# Documents: setup guide for an AI agent

Read this before you set up, adapt or deploy this block. It covers the data structure, how to map it onto an
existing workspace, the setup steps and the known limits.

## What it is

A **page block** (a custom block you add to any page with a slash command). It edits invoices and contracts
stored in Notion databases. Every edit is written to the rows as you type. Next to the form, a paper preview
shows the document exactly as the PDF will look. "Export PDF" asks for a PDF of that preview, and a helper
script on your computer builds it and attaches it to the row (see [PDF export](#pdf-export-how-it-works)).

- Invoices have line items (quantity × unit price), VAT and totals. Money is calculated in integer cents.
- Contracts have clauses you can tick on or off. Clause text can use `{{variables}}` that are filled from the
  contract's fields: `provider`, `client`, `start_date`, `end_date`, `fee`, `payment_days`, `notice_days`,
  `place`. An unknown variable stays visible as typed.
- "Duplicate" copies a document with its items or clauses and gives it the next number (`INV-2026-042` →
  `INV-2026-043`).

## Files

| Path | What it is |
|---|---|
| `src/index.ts` | The Worker. Declares the custom block: key and slash command `documents`, data sources, grants. |
| `src/shared/schema.ts` | **The manifest's data sources.** Database names, property names and types. The one place to rename properties. |
| `src/shared/model.ts`, `money.ts` | Document model, totals, `{{variable}}` filling, the fingerprint that ties a PDF to a draft. |
| `src/shared/layout.ts`, `pdf.ts`, `metrics.ts` | A4 layout as drawing operations. The SVG preview and the PDF writer both paint these, so they match. `metrics.ts` is generated from the fonts. |
| `blocks/documents/` | The block UI (React + Vite). `harness.html` runs it on the sample rows in memory. |
| `scripts/setup.ts` | Creates or checks the databases and binds the deployed block to them. |
| `scripts/seed.ts`, `seed/seed.ts` | Adds the invented sample rows. |
| `scripts/exporter.ts` | The PDF exporter that runs on your computer. |
| `scripts/render-samples.ts` | Writes the sample documents as PDFs to a folder, without Notion. |
| `fonts/` | Bricolage Grotesque, Instrument Sans and Source Serif 4, under the SIL Open Font License (`fonts/OFL.txt`). |

## Data structure

Three databases. Line items and Clauses each point to one document through a relation called `Document`.
Names below are the defaults in `src/shared/schema.ts`. The key (left column) is what the code uses; never
change keys, only names.

"Block" means the custom block in the browser. "Exporter" means `scripts/exporter.ts`.

### Documents

One row per invoice or contract.

| Key | Property | Type | Options / notes | Read by | Written by |
|---|---|---|---|---|---|
| `title` | Title | title | Contract title; for invoices only a label in the database | block, exporter | block |
| `type` | Type | select | `Invoice`, `Contract`. Anything else is treated as Invoice. | block, exporter | block (on duplicate) |
| `number` | Number | rich_text | e.g. `INV-2026-041`. Also names the PDF file. | block, exporter | block |
| `client` | Client | rich_text | | block, exporter | block |
| `clientAddress` | Client address | rich_text | Multi-line | block, exporter | block |
| `provider` | Provider | rich_text | Your company name | block, exporter | block |
| `providerAddress` | Provider address | rich_text | Multi-line, can include email or bank details | block, exporter | block |
| `currency` | Currency | select | `EUR`, `USD`, `GBP`. Empty means EUR. | block, exporter | block |
| `issueDate` | Issue date | date | Invoice date, or "Dated" on a contract | block, exporter | block |
| `dueDate` | Due date | date | Invoice only | block, exporter | block |
| `taxRate` | VAT rate | number | Percent, e.g. `19`. Invoice only. | block, exporter | block |
| `terms` | Terms | rich_text | Text under the totals. Invoice only. | block, exporter | block |
| `net` | Net | number | Saved sum, so native views and formulas can use it | block | block, exporter |
| `tax` | VAT | number | Saved VAT amount | block | block, exporter |
| `total` | Total | number | Saved total | block | block, exporter |
| `startDate` | Start date | date | Contract only | block, exporter | block |
| `endDate` | End date | date | Contract only | block, exporter | block |
| `fee` | Fee | number | Fixed fee. Contract only. | block, exporter | block |
| `paymentDays` | Payment days | number | Whole days. Contract only. | block, exporter | block |
| `noticeDays` | Notice days | number | Whole days. Contract only. | block, exporter | block |
| `place` | Place | rich_text | Place of court. Contract only. | block, exporter | block |
| `pdf` | PDF | files | The exported PDF | block (Open PDF) | exporter |
| `pdfStatus` | PDF status | select | `Not exported`, `Requested`, `Building`, `Ready`, `Failed` | block, exporter | block (`Requested`), exporter (the rest) |
| `pdfRequest` | PDF request | rich_text | Fingerprint of the preview the user exported. Internal. | exporter | block |
| `pdfVersion` | PDF version | rich_text | Fingerprint of the PDF on the row. The block compares it with the draft to say "matches this draft" or "draft has changed". Internal. | block | exporter |
| `pdfNote` | PDF note | rich_text | Error text when an export failed. Internal. | block | block, exporter |

### Line items

The priced lines of an invoice.

| Key | Property | Type | Notes | Read by | Written by |
|---|---|---|---|---|---|
| `item` | Item | title | | block, exporter | block |
| `document` | Document | relation → Documents | One document per line. One-way is enough; a two-way relation also works. | block, exporter | block (on create) |
| `position` | Position | number | Sort order | block, exporter | block (on create) |
| `quantity` | Quantity | number | Up to two decimals | block, exporter | block |
| `unit` | Unit | rich_text | e.g. `hours`, max 8 characters in the form | block, exporter | block |
| `unitPrice` | Unit price | number | | block, exporter | block |
| `amount` | Amount | number | Saved quantity × unit price, rounded to the cent | block | block |

The block archives a line row when you remove an item.

### Clauses

The clauses of a contract.

| Key | Property | Type | Notes | Read by | Written by |
|---|---|---|---|---|---|
| `title` | Clause | title | | block, exporter | block |
| `document` | Document | relation → Documents | One document per clause | block, exporter | block (on create) |
| `position` | Position | number | Sort order and clause number | block, exporter | block (on create) |
| `included` | Included | checkbox | Unticked clauses are not printed | block, exporter | block |
| `text` | Text | rich_text | May contain `{{variables}}` | block, exporter | block |

There are no formulas or rollups. Totals are calculated in code and saved as plain numbers. The setup script
gives money columns the "number with commas" format; any number format works.

### Grants (what each viewer approves)

Declared in `src/index.ts`:

- `page.read`, `page.insert`, `page.update` on all three data sources.
- `page.archive` on Line items only (removing an item).

Notion shows each viewer an access card listing these the first time they open the block. They approve it
once per bound data source.

## Adapting it to an existing workspace

You can point the block at databases you already have.

1. **Rename in one place.** Edit the `name` values in `src/shared/schema.ts` to match your property names.
   Keep the keys. The database `name`s there are only used when the setup script creates databases.
2. **Every declared property must exist with the declared type.** The setup script checks this and lists
   everything missing or of the wrong type. Removing a property from `schema.ts` is not supported without code
   changes (the model, layout and exporter read them by key). If your database lacks some, add them; the
   internal ones (`PDF request`, `PDF version`, `PDF note`) can be hidden in your views.
3. **Select options.** `Type` needs `Invoice` and `Contract`. `PDF status` needs all five statuses. `Currency`
   needs the codes you use. The setup script warns about missing options. Add them in Notion; the block may
   not be able to create them itself.
4. **Relations.** `Document` on Line items and on Clauses must point to the Documents data source. If your
   invoices and contracts live in two databases, this block does not fit as is: it expects one Documents
   database with a `Type`.
5. **Your own company details.** They live on each row (`Provider`, `Provider address`), not in code. Put them
   on one row and use "Duplicate" to start new documents from it.
6. After changing `schema.ts`, run `npm run check`, deploy again, then run `npm run setup` again.

What breaks if something is off:

- Missing or wrong-typed property: `npm run setup` stops and names it; the block is not bound.
- Relation pointing elsewhere: setup stops.
- Missing select option: writing that value fails, and the block shows "Not saved" with Notion's message.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public
  beta; check with `ntn workers availability`.
- Node.js 22.23 or newer (the scripts run TypeScript directly with Node's built-in type stripping), npm 10.
- The Notion CLI `ntn`, logged in to that workspace: `ntn login`. Every script uses your own `ntn` login.

### Steps

Run everything from this folder.

```bash
npm ci
npm test && npm run check       # optional, takes a few seconds

ntn workers deploy --name documents   # first deploy; later deploys: ntn workers deploy
```

The first deploy writes `workers.json` (git-ignored). It builds the block with `npx vite build`.

Then create the databases, or reuse yours, and bind the block:

```bash
# A) create all three databases on a page you choose (page id or the id part of its URL)
NOTION_PARENT_PAGE_ID=<page-id> npm run setup -- --seed

# B) reuse existing databases (data source ids; get one with: ntn api v1/databases/<database-id>)
DOCUMENTS_DATA_SOURCE_ID=<id> LINE_ITEMS_DATA_SOURCE_ID=<id> CLAUSES_DATA_SOURCE_ID=<id> npm run setup
```

You can mix both: pass the ids you have and `NOTION_PARENT_PAGE_ID` for the rest. Setup:

1. creates the missing databases (inline, on the parent page),
2. checks every property in `schema.ts` against the data sources and stops with a list if anything is wrong,
3. binds the deployed block definition to the three data sources
   (`PATCH v1/custom_block_definitions/<id>` with `property_ids_by_key`),
4. tidies the column order of the tables it created,
5. with `--seed`, adds two sample invoices and one sample contract (all invented). `npm run seed` does the same
   on its own. Seeding only adds rows.

It saves the ids in `.notion-ids.json` (git-ignored). Running it again reuses them and rebinds.

### Add it to a page

In Notion, type `/documents` on any page and pick the block. Each viewer approves the access card once.
Putting the three databases on the same page, under the block, works well: the native rows update live as you
edit, and the PDF shows up in the `PDF` column.

You can also place an instance from the CLI: `ntn workers customblocks make --key documents --target <page-url>`.

### Local preview

- `npm run preview` opens the block on the sample rows in memory (`harness.html`), no Notion needed. Add
  `?fail`, `?stuck`, `?empty` or `?loading` to the URL to see error and empty states.
- `ntn workers customblocks dev` runs Notion's dev shell, a mock host for the real block.
- `npm run samples -- <folder>` writes the sample documents as PDFs.

## PDF export: how it works

A custom block runs in a sandboxed iframe without `allow-downloads`. These routes do not work there:
`<a download>` (nothing arrives), `showSaveFilePicker` (blocked in cross-origin frames), `openExternalUrl`
with a `data:` URL (only http/https), and a PDF in a frame (blocked by the content security policy).

So export is split in two:

1. **The block** saves the draft, then sets `PDF status` to `Requested` and writes a fingerprint of the
   preview into `PDF request`.
2. **The exporter** (`npm run exporter`) runs on your computer with your own `ntn` login. It polls the
   Documents database every second for `Requested` (or interrupted `Building`) rows, waits until the saved rows
   match the fingerprint, builds the PDF with the same layout code and fonts as the preview, uploads it through
   the Notion Files API (`ntn files create`) and attaches it to `PDF`. Then it sets `Ready`, `PDF version`
   and the saved totals. On an error it sets `Failed` and writes the reason to `PDF note`.

```bash
npm run exporter                    # stops by itself after 60 minutes
npm run exporter -- --minutes 480   # longer
npm run exporter -- --once          # handle what is waiting now, then exit
```

If the exporter is not running, the block shows "Making PDF", and after 20 seconds a note that the exporter
does not seem to be running. The request stays on the row and is handled the next time the exporter runs.

**Hosted alternative (not included).** To drop the local script, the PDF has to be built on a server. A
Worker webhook could reuse `buildModel` and `renderPdf`, but uploading files needs a Notion API token: create a
Notion integration, share the three databases with it, store its token in the Worker's environment
(`ntn workers env`), write the webhook and have the block call it or have the exporter logic run there. None of
this is in this folder.

## Known limits and gotchas

- The paper is always A4, in English, with dates written as "8 December 2026". Date fields in the form follow
  the browser's language.
- Characters the bundled fonts don't have, such as emoji or most non-Latin scripts, print as "?" in both the
  preview and the PDF. After swapping a font in `fonts/` (keep the file names), run `npm run metrics`.
- Currency symbols exist for EUR, USD and GBP; other codes print as `XYZ 1,234.00`. The block's currency
  menu offers only those three.
- One document can have at most 999 items or clauses (the block's query limit). Above that, export is off.
- The block has a fixed light look on purpose, also on dark Notion pages. It was not checked in the Notion
  desktop or mobile apps.
- "Open PDF" opens Notion's signed file link; Notion may first show a link dialog. "Show row" opens the row in
  a side peek, where the file is in the `PDF` property.
- Removing an item archives its row. A removed row may still arrive from the live query for a moment; the
  block hides it.
- Clauses can't be deleted from the block; untick them or delete the row in Notion.
- The PDF is only as current as its fingerprint. When the draft changes after export, the block says so and
  you export again.
