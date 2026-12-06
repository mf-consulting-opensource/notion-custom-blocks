# Energy

A custom view for a Notion Tasks database that lays today's tasks under the energy curve of a day: deep work in the morning, a dip after lunch, steady work in the afternoon, light work in the evening. Drag a task to another part of the day and its Energy property changes in the table. Too many deep tasks for one morning? The extra one sticks out of the curve in red.

![Energy: today's tasks under the day's energy curve](../../docs/screenshots/energy.png)

- **Block type:** custom database view (add a view on the Tasks database, choose Custom, pick Energy)
- **Needs:** one Tasks database (13 properties, writes only `Energy`). Shared with Today and Grove.

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to map your own database, and each step.

## Quick commands

```bash
npm ci
ntn workers deploy --name energy                 # first deploy
TASKS_DATA_SOURCE_ID=<id> npm run setup          # or NOTION_PARENT_PAGE_ID=<page id> for a new database
npm run seed                                     # optional sample tasks with Energy levels
npm run dev                                      # local preview with sample data
npm test && npm run check                        # unit tests and types
```
