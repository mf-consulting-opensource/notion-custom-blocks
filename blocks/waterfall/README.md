# Waterfall

A project plan as a Gantt chart inside a Notion page, built on two ordinary databases. Pick a task, say
it runs a few working days late, and the block shows the cascade: which tasks and milestones move, which
ones have enough room to stay put, and how far the end date slips. Apply writes the new dates to the task
rows and logs the change, so Undo can put everything back. It shows that a custom block can do real
dependency maths on Notion data and write the result back.

![Waterfall: a three-day slip moving opening day from 23 to 26 February](../../docs/screenshots/waterfall.jpg)

- **Block type:** page block (insert it with `/waterfall`; give the page full width)
- **Needs:** two databases, **Tasks** (Task, Ref, Phase, Owner, Status, Dates, Milestone, Notes, and a
  `Depends on` relation to itself) and **Plan Changes** (the change log Undo reads)
- **Goes with:** [`../waterfall-slip-and-gates`](../waterfall-slip-and-gates), a layout module and a
  database view on the same two databases

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how
dates are calculated (working days, holidays), how to reuse a database you already have, and each deploy
step.

```sh
npm ci
npm test && npm run check
ntn workers deploy --name waterfall
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # or TASKS_DATA_SOURCE_ID=<id> CHANGES_DATA_SOURCE_ID=<id> npm run setup
npm run seed                                     # optional: an invented 33-row project, moved to this week
npm run preview                                  # local preview with sample data, no Notion needed
```

Then type `/waterfall` on the page.
