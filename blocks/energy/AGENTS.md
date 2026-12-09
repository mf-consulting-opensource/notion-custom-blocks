# Energy: setup guide for an AI agent

Read this whole file before you change anything in the user's Notion workspace.

## What it is

Energy shows today's tasks under a curve of the day's energy: deep work in the morning, a dip after lunch, steady work in the afternoon, light work in the evening. Drag a task to another part of the day and its `Energy` property changes. A task that does not fit is outlined in red.

Block type: **custom database view**. It is a view of the Tasks database, next to its table or board views.

It needs one database, **Tasks**, the same one the Today and Grove blocks in this repo use. If the user already set up Today, reuse that database.

## Data structure

### Tasks (one row per task)

This is the shared Tasks schema of the Today, Energy, Grove and Daylight blocks. Energy needs the 13 properties marked "yes". The only property it writes is `Energy`. `Session started` is used only by Today and Grove; setup creates it on a new database, but Energy does not need it.

| Key in `src/manifest.ts` | Property name | Type | Options | Energy needs it | Energy reads | Energy writes |
|---|---|---|---|---|---|---|
| `title` | Task | title | | yes | yes | no |
| `status` | Status | status | Not started, In progress, Done (Notion's defaults) | yes | yes | no |
| `day` | Day | date (date only) | | yes | yes | no |
| `area` | Area | select | Writing, Design, Planning, Admin, Errands (any names work) | yes | yes (shown on steady cards) | no |
| `note` | Next step | `rich_text` (SDK value `richText`) | | yes | yes (shown on deep cards) | no |
| `order` | Order | number | | yes | yes (sort) | no |
| `energy` | Energy | select | Deep, Steady, Light | yes | yes | yes |
| `focusedMinutes` | Focused minutes | number | | yes | yes ("min focused") | no |
| `completedAt` | Completed at | date (with time) | | yes | yes | no |
| `sessionState` | Session | select | Running, Paused, Finished | yes | yes | no |
| `sessionMinutes` | Session length (min) | number | | yes | yes | no |
| `sessionSeconds` | Session seconds | number | | yes | yes | no |
| `sessionStartedMs` | Session started (ms) | number | | yes | yes | no |
| `sessionStartedAt` | Session started | date (with time) | | no (Today, Grove) | no | no |

No relations, formulas or rollups.

What the picture means:

- Only `Energy` is stored. Where a card sits comes from its level, its `Order` and the clock. There is no time or duration per task.
- A task shows when it is not Done and its `Day` is today or earlier, or when it was completed today. A task with an empty `Day` does not show. A task without `Energy` waits in a tray at the top ("How much energy do these need?").
- The parts of the day and how many tasks each holds are fixed choices in `blocks/energy/src/day.ts`: morning from 7:00 (Deep, 2 tasks), after lunch from 12:00 (Light, 1), afternoon from 14:00 (Steady, 2), evening from 17:30 to 22:00 (Light, 2). Light tasks go to the dip after lunch first, then to the evening; from 14:00 they all go to the evening. Change these numbers to fit the user's day.
- "Fits right now" is the first open task at the current level, or an easier one. A task with a running focus session (started in Today or Grove) takes its place.
- "min focused" is the sum of `Focused minutes` over the same rows Today counts.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the single place to rename properties.** Change the `name` of a property to the name in the user's database; never change the key on the left. Types must match.
- To reuse an existing database, pass its id: `TASKS_DATA_SOURCE_ID=<id> npm run setup`. A database id (from the database URL) works when the database has one data source; otherwise pass the data source id (`ntn datasources resolve <database-id>` lists them).
- Setup checks every property the manifest declares. A **missing** property is added with the type and options in the table (never renamed, retyped or removed). On a database set up by Today, that is usually only `Energy`. A property with the **wrong type** stops setup with a message naming it. Run `npm run setup -- --check` first to see what would change without changing anything.
- All 13 properties are required for the view to load. If the user does not track focus sessions, keep the session properties anyway (empty is fine) or remove them from the manifest and from `blocks/energy/src/task.ts`, then run `npm run check`.
- **Option names live in the code.** The view writes `Deep`, `Steady`, `Light` (`blocks/energy/src/day.ts`) and reads the status `Done` and the session names `Running`, `Paused`, `Finished`. Setup adds missing `Energy` options. If the user's Status uses another name for done, change it in `blocks/energy/src/day.ts`, `task.ts` and `store.ts`.
- **Time zone.** "Today" and the hour on the curve use the viewer's browser time zone. To make everyone share one zone, set `ZONE` in `blocks/energy/src/dates.ts` to an IANA name such as `"America/New_York"`.
- **Grants** (shown to each viewer in Notion's access review): read and edit pages in Tasks. The view cannot add or delete tasks.

## Setup and deploy, step by step

Prerequisites:

- A Notion plan that can run Workers (Business or Enterprise). Custom blocks are in public beta; check with `ntn workers availability --json` that `customBlocksAvailability` is `enabled` and `canCreateWorker` is `true`.
- Node 24 or later (Notion's Workers SDK asks for 24+; `package.json` allows 22.23.4+).
- The `ntn` CLI, logged in to the workspace you want (`ntn login`). Every script here uses your own `ntn` login.
- Your `ntn` user must be able to edit the parent page or the existing Tasks database.

Steps, from this folder:

```bash
npm ci
npm test && npm run check                       # optional: unit tests and types
ntn workers deploy --name energy                # first deploy; later deploys: ntn workers deploy
TASKS_DATA_SOURCE_ID=<id> npm run setup         # reuse the Tasks database (for example Today's)
# or: NOTION_PARENT_PAGE_ID=<page id> npm run setup   # new Tasks database on that page
npm run seed                                    # optional: six invented tasks with Energy levels
```

`npm run setup` creates or checks the database, saves the ids to `.notion-ids.json` (git-ignored), and binds the deployed view's definition to the database (`PATCH v1/custom_block_definitions/<id>` with `property_ids_by_key`). The view always uses these definition defaults: Notion's API cannot yet set bindings on a single custom view. Setup is safe to re-run. If you run it before deploying, it prepares the database and tells you to deploy and run it again. `npm run setup -- --seed` does setup and seed in one go. The seed adds Energy levels to sample tasks that are already there (from Today's seed) without adding them twice.

Add it in Notion:

1. Open the Tasks database, add a view (`+` next to the view tabs), choose **Custom**, then pick **Energy**. Rename the view if you like.
2. On first load, each viewer sees **Review access** listing the Tasks database (read and edit). They click **Allow** once.
3. Viewers also need access to the Tasks database itself. Custom block access does not grant data access.

Local preview without Notion:

```bash
npm run dev    # writes sample rows to data/ (git-ignored), then runs: ntn workers customblocks dev
```

Open the printed dev shell URL. The sample data is local; nothing reaches Notion.

## Known limits

- Without dragging: tap a card, then pick Deep, Steady or Light below it. **Undo** is offered for 8 seconds after a move. Escape cancels a drag.
- With a side peek open, the view keeps a minimum width of 600px and is cut off on the right. Use a wide window.
- The curve and the parts of the day are the same for everyone (see `day.ts`); they are not learned from anyone's data.
- Tested in Chrome on desktop. The Notion desktop app, mobile and touch were not tested.
- Custom blocks do not render on published Notion Sites.

## Files

- `src/index.ts`: the Worker and the view declaration (key `energy`, grants).
- `src/manifest.ts`: the properties the view needs.
- `blocks/energy/`: the React view. `src/day.ts` places tasks on the curve, `src/task.ts` maps rows, `src/store.ts` queries and saves.
- `scripts/setup.mjs`, `scripts/seed.mjs`, `scripts/sample.mjs`: setup, sample rows in Notion, sample rows for the dev shell.
- `scripts/tasks-schema.mjs`, `scripts/notion.mjs`, `scripts/seed-tasks.mjs`: shared with the Today, Grove and Daylight folders, identical there.
