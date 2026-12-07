# Waterfall: setup guide for an AI agent

Read this before you set up, adapt or change this block. It is written for a coding agent
(Claude Code, Codex, Notion AI) and for people who prefer to do it by hand.

## What it is

A project plan as a Gantt chart, inside a Notion page. Pick a task, say it runs 1, 3 or 5 working days
late (or drag its bar), and the block shows what moves: every task and milestone after it, and the last
day of the plan. **Apply** writes the new dates to the task rows and logs the change, so **Undo** can put
them back.

- **Block type:** page block. Insert it with `/waterfall`. It is wide: give the page full width.
- **Worker capability key:** `waterfall`.
- **Sister folder:** [`../waterfall-slip-and-gates`](../waterfall-slip-and-gates) has two more blocks on the
  same two databases: a layout module for one task's page ("If this slips") and a database view
  ("Gates"). Both folders declare exactly the same databases, so one set serves all three blocks.

## The data structure

Two databases. Names are the defaults in `src/index.ts` (the manifest). Each database has one data source.

### Tasks

One row per task or milestone. The whole data source is one plan (see "Limits").

| Property | Type | Options / target | Block reads | Block writes |
|---|---|---|---|---|
| `Task` | title | | yes: the task name | no |
| `Ref` | rich_text | free text such as `3.4` | yes: label and sort order | no |
| `Phase` | select | any; a leading number sorts phases (`3 Build-out`) and is hidden on screen | yes: groups rows | no |
| `Owner` | select | any | yes | no |
| `Status` | select | `Not started`, `In progress`, `Done` (exact names) | yes | no (the Gates view in the sister folder writes it) |
| `Dates` | date, with end date | start = first working day, end = last working day; a one-day row has no end | yes | **yes**, on Apply and Undo |
| `Milestone` | checkbox | | yes: diamonds, and the last milestone names the end date | no |
| `Depends on` | relation | to **Tasks itself** (the same data source), two-way | yes: finish-to-start links | no |
| `Notes` | rich_text | | yes: shown in task details | no |
| `Holds up` | relation | the reverse side of `Depends on`; created by setup | no (not in the manifest) | no |

A row "depends on" the rows that must finish before it can start. `Holds up` is the same link seen from
the other end. Notion keeps it in sync; the blocks don't need it, it is there for people.

### Plan Changes

One row per applied slip. This is the change log that Undo reads. People rarely edit it.

| Property | Type | Options | Block reads | Block writes |
|---|---|---|---|---|
| `Change` | title | e.g. `Gas line and exhaust duct: +3 working days` | yes | yes |
| `State` | select | `Applying`, `Applied`, `Partly applied`, `Undoing`, `Undone`, `Partly undone` (exact names) | yes | yes |
| `Rows moved` | number | | no | yes |
| `Delivery before` | date | last day of the plan before the change | yes | yes |
| `Delivery after` | date | last day of the plan after it | yes | yes |
| `Old and new dates` | rich_text | one line per row: `<page id> start/end > start/end` | yes: Undo uses it | yes |
| `Logged` | created_time | | yes: newest first | no (Notion sets it) |

No formulas or rollups.

### Grants (in `src/index.ts`)

- `page.read` on Tasks and Plan Changes
- `page.update` on Tasks (dates) and Plan Changes (state)
- `page.insert` on Plan Changes (one log row per Apply)

## How dates are calculated

- **Working days.** Monday to Friday, without these holidays every year: 24, 25 and 31 December,
  1 January, Good Friday and Easter Monday. Edit `FIXED_HOLIDAYS` and `EASTER_HOLIDAYS` at the top of
  `blocks/waterfall/src/calendar.ts`. Keep that file identical to `../waterfall-slip-and-gates/shared/calendar.ts`.
- **Slips are in working days.** "+3 days" means three working days. Weekends and holidays are skipped.
- **Finish-to-start.** A task can start on the first working day after all of its `Depends on` rows end.
- **Moves only as far as needed.** A gap in the plan absorbs a slip ("holds"). Nothing is pulled earlier.
- **Status matters.** `Not started` tasks move as a whole. An `In progress` task keeps its start and ends
  later. A `Done` task can't slip. A started task that would have to move is left alone and named.
- **Slack and critical.** Slack is how many working days a task can slip before the plan's last day moves.
  Critical means zero slack (red).
- **The end date** is the last day of any row. If a milestone ends that day (here "Opening day"), its name
  labels the date at the top right.
- **Time zone.** Plain dates have no time zone. Full timestamps, and "today", are read in
  `ZONE = "Europe/Berlin"` in `calendar.ts`. Change it to yours.
- **Durations** are kept in working days when a task moves.

## Adapting it to your workspace

**The manifest is the single place for names.** `src/index.ts` maps a fixed key (left, used by the code)
to your column name (right). To use your own names, change only the right side, deploy again, and run
`npm run setup` again. Data source names (`Tasks`, `Plan Changes`) are labels, not lookups.

**Reusing an existing tasks database.** Run setup with its data source id (step 4 below). Setup checks
every declared column exists with the right type and the required options, and stops with a list of what
is missing. What each column means for you:

| Column | Needed? | If it is missing |
|---|---|---|
| Task, Dates, Depends on | required | no plan. Rows without dates are listed as "not shown" |
| Status | required | every row counts as Not started |
| Milestone | strongly advised | no diamonds; the end date is labelled by the last task |
| Ref, Phase, Owner, Notes | optional | delete the line from the manifest; the block shows blanks or "No phase" |
| Plan Changes database | required | Apply refuses to change anything without a log row |

- **Status names.** The code matches `Not started`, `In progress` and `Done` literally. If your options are
  called something else, translate them in `toTask()` in `blocks/waterfall/src/notion-store.ts`.
- **A Notion "Status" property instead of select.** Change `type: "select"` to `type: "status"` for
  `status` in the manifest, and read `p.status?.name` as well as `p.select?.name` in `option()` in
  `notion-store.ts`. Setup then checks the type but not the options.
- **One plan per data source.** The block loads every row. If your Tasks database holds many projects,
  add a filter to the query in `useNotionPlan()` in `notion-store.ts`, for example on a Project relation
  (`NotionDataSource.fromKey("tasks").createQuery({ filter: … })`). See
  `node_modules/@notionhq/custom-blocks/docs/data-sources.md` for filters.
- **Heading.** The plan's title is the `PROJECT` constant at the top of `blocks/waterfall/src/App.tsx`.
- **Sharing databases with the sister folder.** Set this folder up first, then run the other folder's setup
  with the two ids this one prints (they are also in `.notion-ids.json`). Change column names in both
  manifests together.

## Setup and deploy, step by step

1. **Prerequisites.**
   - A Notion plan that can run Workers (Business or Enterprise). Custom blocks are in public beta. Check
     with `ntn workers availability --json`: `customBlocksAvailability` should be `enabled` and
     `canCreateWorker` true.
   - Node.js 22.18 or newer (the SDK recommends 24). The scripts run TypeScript directly with `node`.
   - The `ntn` CLI, logged in to the workspace you want (`ntn login`).
2. **Install and check.** This block pins Custom Blocks 0.10.0, Workers 0.9.13 and the local dev shell 0.6.3. In this folder:
   ```sh
   npm ci
   npm test          # the date engine: holidays, slack, slips, partial writes, undo
   npm run check     # typecheck
   ```
3. **Deploy the Worker.** `ntn workers deploy --name waterfall`. The first deploy needs `--name` and
   writes `workers.json` (git-ignored). Later deploys are just `ntn workers deploy`.
4. **Create or connect the databases and bind the block.** Either
   ```sh
   NOTION_PARENT_PAGE_ID=<page id> npm run setup
   ```
   which creates `Tasks` (with `Depends on` / `Holds up`) and `Plan Changes` as inline databases on that
   page, or reuse existing ones:
   ```sh
   TASKS_DATA_SOURCE_ID=<id> CHANGES_DATA_SOURCE_ID=<id> npm run setup
   ```
   `ntn datasources resolve <database id>` prints a database's data source id. You can mix both: give one
   id and a parent page for the other. Setup checks every column, adds nothing to an existing database
   unless you pass `--add-options` (adds missing select options), binds the deployed block definition to
   the two data sources (`PATCH v1/custom_block_definitions/<id>`) and reads the binding back. It saves the
   ids in `.notion-ids.json` (git-ignored), so later runs need no variables. If you ran setup before
   deploying, run it again after the deploy to bind.
5. **Optional sample project.** `npm run seed` does the same as setup and then adds an invented project
   (a coffee roastery fitting out its shop: 33 rows, 6 phases, 7 milestones) to an empty Tasks database.
   Its dates move to the current week, so it is always "in progress". It refuses to add rows to a
   database that already has some.
6. **Add it in Notion.** Open the page, set it to full width, type `/waterfall` and pick **Waterfall**.
   Or from this folder: `ntn workers customblocks make --key waterfall --target <page id> --json`.
7. **Approve access.** The first time each person opens the page, Notion shows a review card listing the
   two databases the block wants. Each viewer approves it once. Viewers also need access to both databases
   themselves: the block doesn't grant data access.

**Local preview, no Notion needed.** `npm run preview` opens the block on in-memory sample rows. URL
options: `?theme=dark`, `?fail=3` (the first three writes fail, to see the partial-save screen),
`?state=loading|error|empty|cycle`. `npm run dev` starts Notion's own dev shell
(`ntn workers customblocks dev`) if you prefer it.

## Using it

- Click a task to select it, then **+1 / +3 / +5 days**, or drag its bar right. The chart shows ghosts at
  the old dates and marks what moved. **Apply to N rows** saves; **Discard** forgets it.
- Click a phase name for that phase only. **Details** (or double-click a bar) shows a task, its links and
  slack, and **Open row** opens the Notion row in side peek.
- **Undo last change** restores the dates logged by the newest change, also after a reload.
- Finished phases are folded by default.

## Known limits and gotchas

- **Apply writes the log first, then the rows.** If some writes fail, the block says how many rows were
  saved and offers **Finish saving** or **Put old dates back**. This was tested with simulated failures,
  not with real failing writes.
- **Rows someone else edited since are left alone** and named, never overwritten. Two people slipping the
  plan at the same moment was not tested.
- **At most 999 rows** are loaded. With more, the block says the plan is incomplete and turns slips off.
- **Dependency loops** are named, and slips are off until you remove one link.
- **Wide block.** About 950 px tall and best at 1,000 px or more wide. It works down to about 700 px.
  In a side peek, Notion cuts off the right part.
- **Undo across blocks.** The sister folder's "If this slips" writes the same log, so either block can
  undo the other's change. Same code and format; not tried live.
- **Long change logs** are split into several text pieces (Notion allows 2,000 characters per piece).
  Covered by tests, not yet checked live with a very large slip.
- **Notion Sites** don't show custom blocks.
- Checked live by the author: a 3-day slip writing exactly 14 rows and one log row, Undo after a reload
  (all rows back), drag, phase and task screens, Open row, light theme at about 700 and 1,200 px. Dark
  theme only in the local preview. The setup script was tested against a stand-in for `ntn`, not live.

## Files

- `src/index.ts`: the Worker and the manifest.
- `blocks/waterfall/src/`: the block. `schedule.ts` (dependency engine), `calendar.ts` (working days),
  `changes.ts` (writing, logging, undo), `notion-store.ts` (Notion reads and writes), `App.tsx`,
  `Gantt.tsx`, `Details.tsx`. `engine.test.ts` tests the engine.
- `blocks/waterfall/preview/`: the in-memory preview.
- `seed/project.ts`: the invented sample project.
- `scripts/setup.ts`: setup, binding and seeding. Identical in both waterfall folders.
