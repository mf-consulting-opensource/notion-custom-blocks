# Today

A calm daily task list for Notion with a focus timer. Pick a task, start a session, pause, complete. The timer lives on the task's row, not in the browser, so it survives a reload and shows the same time in every tab. Your table stays the source of truth: status, completed time and focused minutes are written straight to it.

![Today: the day's tasks with one done](../../docs/screenshots/today.png)

- **Block type:** page block (`/today` on any page)
- **Needs:** one Tasks database (13 properties). Energy and Grove can share it.

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to map your own database, and each step.

## Quick commands

```bash
npm ci
ntn workers deploy --name today                  # first deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup    # or TASKS_DATA_SOURCE_ID=<id> to reuse a database
npm run seed                                     # optional sample tasks
npm run dev                                      # local preview with sample data
npm test && npm run check                        # unit tests and types
```
