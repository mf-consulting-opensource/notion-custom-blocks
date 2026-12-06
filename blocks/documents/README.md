# Documents

Write invoices and contracts inside Notion. The block shows a form next to a live paper preview. Every edit is
saved to your Notion databases as you type, totals are calculated in cents, and contract clauses can be
ticked on or off and use `{{variables}}` like the fee or the start date. "Export PDF" turns the preview into a
PDF and attaches it to the document's row. The PDF is built by a small script that runs on your computer with
your own Notion CLI login, because a custom block can't create files itself.

![The Documents block: an invoice form on the left, the paper preview on the right](../../docs/screenshots/documents.jpg)

- **Block type:** page block (slash command `/documents`)
- **Databases:** Documents, Line items (relation to Documents), Clauses (relation to Documents)

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to reuse
databases you already have, and how PDF export works.

```bash
npm ci
ntn workers deploy --name documents
NOTION_PARENT_PAGE_ID=<page-id> npm run setup -- --seed   # creates the databases, binds the block, adds samples
npm run exporter                                          # keep running while you export PDFs
```

Then type `/documents` on a Notion page.

Other commands: `npm test`, `npm run check`, `npm run preview` (the block on sample data, no Notion), `npm run
samples -- <folder>` (sample PDFs).

Fonts in `fonts/` are under the SIL Open Font License, see `fonts/OFL.txt`.
