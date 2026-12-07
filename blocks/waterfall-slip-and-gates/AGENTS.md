# If this slips + Gates: setup guide for an AI agent

Read this before you set up, adapt or change these blocks. It is written for a coding agent
(Claude Code, Codex, Notion AI) and for people who prefer to do it by hand.

## What it is

One Worker with two custom blocks that sit inside a waterfall plan's own Tasks database:

- **If this slips** — a **layout module** on every task's page. For the task you have open: what it waits
  for, what it holds up, how many working days of room it has, and a day stepper (1 to 30) that lists the
  milestones, phases and tasks that would move. **Apply** writes the new dates and logs the change;
  **Undo last change** puts them back. Capability key `waterfall-slip`.
- **Gates** — a **custom database view** on Tasks. Every milestone is a gate: how much of the work before
  it is done, whether it is on track against today, and the one task holding it. **Mark done** (or
  **Mark passed** for a milestone) sets that task's Status; **Undo** reverts it. Capability key
  `waterfall-gates`.

**Sister folder:** [`../waterfall`](../waterfall) is the full Gantt page block on the same two databases.
Both folders declare exactly the same databases, columns and options, so one set serves all three blocks.
This folder works on its own too.

## The data structure

Two databases. Names are the defaults in `src/index.ts` (the manifest). Each database has one data source.
"If this slips" uses both. "Gates" uses only Tasks.

### Tasks

One row per task or milestone. The whole data source is one plan (see "Limits").

| Property | Type | Options / target | Reads | Writes |
|---|---|---|---|---|
| `Task` | title | | both blocks | no |
| `Ref` | rich_text | free text such as `3.4` | both: sort order | no |
| `Phase` | select | any; a leading number sorts phases (`3 Build-out`) and is hidden on screen | If this slips: groups what moves | no |
| `Owner` | select | any | both | no |
| `Status` | select | `Not started`, `In progress`, `Done` (exact names) | both | **Gates**: Mark done sets `Done`; Undo sets it back |
| `Dates` | date, with end date | start = first working day, end = last working day; a one-day row has no end | both | **If this slips**: Apply and Undo |
| `Milestone` | checkbox | | both: milestones are the gates | no |
| `Depends on` | relation | to **Tasks itself** (the same data source), two-way | both: finish-to-start links | no |
| `Notes` | rich_text | | Gates: shown under the holding task | no |
| `Holds up` | relation | the reverse side of `Depends on`; created by setup | no (not in the manifest) | no |

A row "depends on" the rows that must finish before it can start. `Holds up` is the same link seen from
the other end; Notion keeps it in sync. The blocks compute both directions from `Depends on`.

### Plan Changes

One row per applied slip. This is the change log that Undo reads. Only "If this slips" uses it.

| Property | Type | Options | Reads | Writes |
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

- If this slips: `page.read` and `page.update` on Tasks and Plan Changes, `page.insert` on Plan Changes.
  It also requests `page.read` on `containing_page` and on `workspace` ("Access all pages", see Known limits). The module follows the open page’s URL to find its
  row in the Tasks query. All task properties come from that bound query.
- Gates: `page.read` and `page.update` on Tasks.

## How dates are calculated

The engine files in `shared/` (`calendar.ts`, `schedule.ts`, `changes.ts`, `format.ts`) are byte-for-byte
the same as in `../waterfall/blocks/waterfall/src/`. A test checks this when both folders sit side by side.
Keep them identical when you change one.

- **Working days.** Monday to Friday, without these holidays every year: 24, 25 and 31 December,
  1 January, Good Friday and Easter Monday. Edit `FIXED_HOLIDAYS` and `EASTER_HOLIDAYS` at the top of
  `shared/calendar.ts`.
- **Slips are in working days.** Weekends and holidays are skipped.
- **Finish-to-start.** A task can start on the first working day after all of its `Depends on` rows end.
- **Moves only as far as needed.** A gap absorbs a slip. Nothing is pulled earlier.
- **Status matters.** `Not started` tasks move as a whole. An `In progress` task keeps its start and ends
  later. A `Done` task can't slip. A started task that would have to move is left alone and named.
- **Room (slack).** Working days a task can slip before the plan's last day moves. Zero room is red.
- **Gates compare the plan with today.** Unfinished work can't end in the past, so an overdue task pushes
  everything behind it, and a gate shows as late by that many working days. A gate counts every task
  upstream of it, however far back; earlier milestones are not counted as tasks.
- **Holding task.** Of the open tasks whose prerequisites are all done, the one with the least room before
  this gate moves.
- **Buffer.** Working days a gate can slip before the last milestone moves.
- **Time zone.** Plain dates have no time zone. Full timestamps and "today" are read in
  `ZONE = "Europe/Berlin"` in `shared/calendar.ts`. Change it to yours.

## Adapting it to your workspace

**The manifest is the single place for names.** `src/index.ts` maps a fixed key (left, used by the code)
to your column name (right). Change only the right side, deploy again, run `npm run setup` again. The
`tasks` and `changes` objects there are shared by both blocks.

**Reusing an existing tasks database.** Run setup with its data source id (step 4 below). Setup checks
every declared column exists with the right type and the required options, and stops with a list of what
is missing.

| Column | Needed? | If it is missing |
|---|---|---|
| Task, Dates, Depends on | required | no plan. A task page without dates says so |
| Status | required | every row counts as Not started, and Gates can't mark anything done |
| Milestone | required for Gates | Gates shows "No gates yet" |
| Ref, Phase, Owner, Notes | optional | delete the line from the manifest; blanks are shown instead |
| Plan Changes database | required for If this slips | Apply refuses to change anything without a log row |

- **Status names.** The code matches `Not started`, `In progress` and `Done` literally. If your options
  differ, translate them in `toTask()` and `setStatus()` in `shared/notion-store.ts`.
- **A Notion "Status" property instead of select.** Change `type: "select"` to `type: "status"` for
  `status` in the manifest, read `p.status?.name` in `option()` and write `{ type: "status", status: { name } }`
  in `setStatus()`, both in `shared/notion-store.ts`.
- **One plan per data source.** The blocks load every row. If your Tasks database holds many projects,
  add a filter to the query in `useTasks()` in `shared/notion-store.ts`, for example on a Project relation.
  See `node_modules/@notionhq/custom-blocks/docs/data-sources.md` for filters.
- **Sharing databases with the Waterfall page block.** If you set up `../waterfall` first, run this
  folder's setup with the two ids it printed (also in its `.notion-ids.json`). Change column names in both
  manifests together.

## Setup and deploy, step by step

1. **Prerequisites.**
   - A Notion plan that can run Workers (Business or Enterprise). Custom blocks are in public beta. Check
     with `ntn workers availability --json`: `customBlocksAvailability` should be `enabled` and
     `canCreateWorker` true.
   - Node.js 22.18 or newer (the SDK recommends 24). The scripts run TypeScript directly with `node`.
   - The `ntn` CLI, logged in to the workspace you want (`ntn login`). Deploy from the account that will
     add the view and the layout module (see step 6).
2. **Install and check.** This block pins Custom Blocks 0.10.0, Workers 0.9.13 and the local dev shell 0.6.3. In this folder:
   ```sh
   npm ci
   npm test          # date engine, slip impact, gates
   npm run check     # typecheck
   ```
3. **Deploy the Worker.** `ntn workers deploy --name waterfall-slip-and-gates`. The first deploy needs
   `--name` and writes `workers.json` (git-ignored). Later deploys are just `ntn workers deploy`.
4. **Create or connect the databases and bind both blocks.** Either
   ```sh
   NOTION_PARENT_PAGE_ID=<page id> npm run setup
   ```
   which creates `Tasks` (with `Depends on` / `Holds up`) and `Plan Changes` as inline databases on that
   page, or reuse existing ones (for example the ones `../waterfall` created):
   ```sh
   TASKS_DATA_SOURCE_ID=<id> CHANGES_DATA_SOURCE_ID=<id> npm run setup
   ```
   `ntn datasources resolve <database id>` prints a database's data source id. Setup checks every column,
   changes nothing on an existing database unless you pass `--add-options` (adds missing select options),
   binds both deployed block definitions (`PATCH v1/custom_block_definitions/<id>`) and reads the binding
   back. It saves the ids in `.notion-ids.json` (git-ignored). If you ran setup before deploying, run it
   again after the deploy to bind. Views and layout modules use these definition-level bindings.
5. **Optional sample project.** `npm run seed` does the same as setup and then adds an invented project
   (a coffee roastery fitting out its shop: 33 rows, 6 phases, 7 milestones) to an empty Tasks database,
   with its dates moved to the current week so the gates are on track today. It refuses to add rows to a
   database that already has some.
6. **Add them in Notion.** The API can't create a custom view or edit a page layout, so both are done in
   the Notion UI:
   - **Gates view:** open the Tasks database as a full page. Hover to the right of the view tabs, click `+`,
     choose **Custom**, then pick **Gates** under "Yours" (or under "More", which has a search). Picking
     Custom creates an empty view straight away; if something goes wrong, use that view's
     **Set up custom view** rather than adding another. Custom views have no native filters or sorts.
     The picker lists blocks deployed by your own account under "Yours".
   - **If this slips module:** open any task row. Hover above the title, **Customize layout**, add a
     module, choose **Custom blocks**, pick **If this slips**, place it (directly under the title works
     well), use **Configure custom block** if it asks for data sources, then **Apply to all pages**. The
     layout editor's preview says "This custom block is unavailable"; that is normal. It renders on the
     rows afterwards.
7. **Approve access.** The first time each person opens one of the blocks, Notion shows a review card
   listing the requested resources. If this slips also requests read access to the current page. Viewers need access to the
   databases themselves: the blocks don't grant data access.

**Local preview, no Notion needed.** `npm run preview` opens both blocks on in-memory sample rows. URL
options: `?block=gates|slip`, `?ref=3.4` (which task page the module is on), `?theme=dark`,
`?today=2026-12-09` (Gates against another day), `?done=3.1,3.4`, `?fail=3` (first three writes fail),
`?state=loading|error|cycle`. `npm run dev` starts Notion's own dev shell (`ntn workers customblocks dev`).

## Known limits and gotchas

- **In a page layout Notion doesn't offer the containing-page approval (custom blocks beta, December 2026).** If this slips
  reads the task page it sits on. On a page, the review card asks for `containing_page` once per page and it works. In the
  Tasks page layout, one shared instance for every row, Notion never offers that approval, and the `data_source:tasks`
  grant does not cover it. So the block also requests `page.read` on `workspace` ("Access all pages"): each user approves
  it once on any row and the module then works on every row (verified live, December 2026). Without it the read fails with
  `grant_required` and the module says so. The row is still found by the page URL, never by an id from the reference.
  Gates and Waterfall are not affected.
- **One layout instance serves every row.** The module follows the task page that is open, including in a
  side peek (down to about 400 px wide). A page that isn't in Tasks says so.
- **Apply writes the log first, then the rows,** the same way as the Waterfall page block. Either block can
  undo the other's change (same code and log format; not tried live). If some writes fail, the module says
  how many rows were saved and offers to finish or revert. Tested with simulated failures only.
- **Rows someone else edited since are left alone** and named. Gates' Mark done refuses if the status
  changed in the meantime. Two people at once was not tested.
- **At most 999 rows** are loaded. With more, slips are turned off because the plan is incomplete.
- **Dependency loops** are named, and slips and gates are off until you remove one link.
- **Old sample dates look late.** Gates measures against today. `npm run seed` moves the sample to the
  current week; a plan whose dates lie in the past shows every open gate as late.
- **Long change logs** are split into several text pieces (Notion allows 2,000 characters per piece).
  Covered by tests, not yet checked live with a very large slip.
- **Notion Sites** don't show custom blocks.
- Checked live by the author: Gates' Mark done (status read back through the API) and its Undo; the
  module's 3-day slip writing exactly 14 rows and one log row, and its Undo; a task with 3 days of room
  that holds the end date until day 4; a milestone and the last task; both blocks in a side peek; switching
  between table and Gates view and reloading. Not verified live: marking a milestone itself passed,
  a real partial save, Notion's dark theme (preview only), and the desktop app. The setup script was
  tested against a stand-in for `ntn`, not live.

## Files

- `src/index.ts`: the Worker and the manifest for both blocks.
- `blocks/slip/src/`: If this slips (`SlipModule.tsx`, `useSaver.ts` for apply and undo).
- `blocks/gates/src/`: Gates (`GatesView.tsx`).
- `shared/`: engine (`calendar`, `schedule`, `changes`, `format`), `impact.ts` (what a slip moves),
  `gates.ts` (gates, holding task, lateness), `notion-store.ts` (Notion reads and writes), `mount.tsx`.
- `preview/`: the in-memory preview of both blocks.
- `test/`: `engine.test.ts` (shared engine), `native.test.ts` (impact and gates).
- `seed/project.ts`: the invented sample project.
- `scripts/setup.ts`: setup, binding and seeding. Identical in both waterfall folders.
