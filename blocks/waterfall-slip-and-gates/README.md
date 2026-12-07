# If this slips + Gates

Two custom blocks for a waterfall plan, living inside its Tasks database rather than on a separate page.
**If this slips** is a module in every task's page layout: what the task waits for, what it holds up, how
much room it has, and a day stepper that lists exactly which milestones and tasks move if it runs late,
with Apply and Undo. **Gates** is a custom view of the database: every milestone as a gate, how much of
the work before it is done, whether it is on track against today, and the one task holding it, with a
Mark done button. It shows that custom blocks can sit in Notion's own places, a page layout and a view tab,
not just on a page.

![If this slips on a task with no room: opening day moved to Fri 26 Feb after a 3-day slip](../../docs/screenshots/waterfall-slip-and-gates.png)

- **Block types:** layout module (If this slips) and custom database view (Gates), one Worker
- **Needs:** two databases, **Tasks** (Task, Ref, Phase, Owner, Status, Dates, Milestone, Notes, and a
  `Depends on` relation to itself) and **Plan Changes** (the change log Undo reads; Gates doesn't need it)
- **Goes with:** [`../waterfall`](../waterfall), the full Gantt page block on the same two databases

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how
dates are calculated, how to reuse a database you already have (or the ones `../waterfall` created), and
each step, including adding the view and the layout module in Notion.

```sh
npm ci
npm test && npm run check
ntn workers deploy --name waterfall-slip-and-gates
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # or TASKS_DATA_SOURCE_ID=<id> CHANGES_DATA_SOURCE_ID=<id> npm run setup
npm run seed                                     # optional: an invented 33-row project, moved to this week
npm run preview                                  # local preview with sample data, no Notion needed
```

Then add **Gates** as a custom view on Tasks (`+` next to the view tabs, **Custom**), and **If this slips**
to the task page layout (**Customize layout**, **Custom blocks**, **Apply to all pages**).

**Experimental (custom blocks beta, December 2026):** in a database page layout Notion never offers the approval to read the page If this slips sits on (`containing_page`). So it also requests **Access all pages** (`page.read` on `workspace`): each user approves it once on any row, and it then works on every row. Without that approval it shows "Notion has not approved reading this page"; adding the block to a row page (`/waterfall-slip`) and approving it there also works. Gates is not affected. Details in `AGENTS.md`.
