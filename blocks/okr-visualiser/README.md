# OKR visualiser

Objectives as water tanks. Each key result is a column: its width is the weight, its water level is the progress,
so the filled area is the objective's progress. Click a key result, drag the water to a new actual, and watch the
objective and the overall figure move before you save. Saving updates the key result in Notion and adds a check-in,
and the history chart shows every check-in. The arithmetic is on screen, so anyone can check how a figure adds up.

![OKR visualiser: one objective open, a key result dragged to a new actual, with its check-in history](../../docs/screenshots/okr-visualiser.png)

- **Block type:** page block (slash command `/okr-visualiser`).
- **Databases:** Objectives, Key results and Check-ins, related in a chain. The same three databases work for
  [What moves this objective](../what-moves-this-objective/).

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, explains how the
percentages are worked out, and shows how to map the block onto OKR databases you already have.

```sh
npm ci
ntn workers deploy --name okr-visualiser
NOTION_PARENT_PAGE_ID=<page id> npm run setup -- --seed   # new databases with sample rows
# or reuse yours:
OBJECTIVES_DATA_SOURCE_ID=<id> KEY_RESULTS_DATA_SOURCE_ID=<id> CHECKINS_DATA_SOURCE_ID=<id> npm run setup
```

Then type `/okr-visualiser` on a Notion page. Other commands: `npm test`, `npm run check`, `npm run dev` (local
preview with sample data), `npm run verify` (compares Notion's formulas with the block's figures).
