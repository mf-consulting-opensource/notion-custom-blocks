# What moves this objective

A module for the page layout of an Objectives database. Open any objective and it tells you which key result to push:
the points each one has won, the points it can still add, the biggest first, and whether the objective is ahead of
or behind an even pace through the quarter. Drag a key result's bar or type a new actual to see what it would do to
the objective, then save it as a check-in.

![What moves this objective: the module under an objective's title, with a new actual being tried](../../docs/screenshots/what-moves-this-objective.jpg)

- **Block type:** layout module (in the page layout of the Objectives database).
- **Databases:** Objectives, Key results and Check-ins, related in a chain. The same three databases work for the
  [OKR visualiser](../okr-visualiser/).

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, explains how the
percentages are worked out, and shows how to map the module onto OKR databases you already have.

```sh
npm ci
ntn workers deploy --name what-moves-this-objective
NOTION_PARENT_PAGE_ID=<page id> npm run setup -- --seed   # new databases with sample rows
# or reuse yours:
OBJECTIVES_DATA_SOURCE_ID=<id> KEY_RESULTS_DATA_SOURCE_ID=<id> CHECKINS_DATA_SOURCE_ID=<id> npm run setup
```

Then open an objective, customize its page layout and add the **What moves this objective** module.

**Experimental (custom blocks beta, December 2026):** in a database page layout Notion never offers the approval to read the page the module sits on (`containing_page`). So it also requests **Access all pages** (`page.read` on `workspace`): each user approves it once on any row, and it then works on every row. Without that approval it shows "Notion has not approved reading this page"; adding the block to a row page (`/what-moves-this-objective`) and approving it there also works. Details in `AGENTS.md`.

 Other commands:
`npm test`, `npm run check`, `npm run verify` (compares Notion's formulas with the module's figures).
