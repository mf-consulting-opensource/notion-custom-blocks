# Today: setup guide for an AI agent

Read this whole file before you change anything in the user's Notion workspace.

## What it is

Today is a calm daily task list with a focus timer. Pick a task, start a focus session, pause, resume, complete. The running session is saved on the task's row, so a reload, a second tab or another person sees the same timer.

Block type: **page block**. It sits on a normal Notion page, added with the slash command `/today`.

It needs one database, **Tasks**. The Energy and Grove blocks in this repo use the same Tasks database, so a user can set up Today first and reuse its database for them later.

## Data structure

### Tasks (one row per task)

This is the shared Tasks schema of the Today, Energy, Grove and Daylight blocks. Today needs the 13 properties marked "yes". `Energy` is used only by the Energy block; setup creates it on a new database so Energy works later, but Today does not need it on an existing one.

| Key in `src/manifest.ts` | Property name | Type | Options | Today needs it | Today reads | Today writes |
|---|---|---|---|---|---|---|
| `title` | Task | title | | yes | yes | when a task is added |
| `status` | Status | status | Not started, In progress, Done (Notion's defaults) | yes | yes | yes |
| `day` | Day | date (date only) | | yes | yes | when a task is added |
| `area` | Area | select | Writing, Design, Planning, Admin, Errands (any names work) | yes | yes | no |
| `note` | Next step | `rich_text` (SDK value `richText`) | | yes | yes | no |
| `order` | Order | number | | yes | yes (sort) | when a task is added |
| `energy` | Energy | select | Deep, Steady, Light | no (Energy block) | no | no |
| `focusedMinutes` | Focused minutes | number | | yes | yes | yes |
| `completedAt` | Completed at | date (with time) | | yes | yes | yes |
| `sessionState` | Session | select | Running, Paused, Finished | yes | yes | yes |
| `sessionMinutes` | Session length (min) | number | | yes | yes | yes |
| `sessionSeconds` | Session seconds | number | | yes | yes | yes |
| `sessionStartedMs` | Session started (ms) | number | | yes | yes | yes |
| `sessionStartedAt` | Session started | date (with time) | | yes | no | yes |

No relations, formulas or rollups.

What the properties mean:

- A task shows on Today when it is not Done and its `Day` is today or earlier, or when it was completed today. A task with an empty `Day` does not show.
- The session is stored as state (`Session`), length, seconds already focused before the current run, and the exact start as epoch milliseconds (`Session started (ms)`). Remaining time is computed from these and the clock. Notion date writes drop seconds, which is why the exact start is a number. `Session started` is a readable copy only; you can hide it and the other session columns in your table.
- Starting a session on one task pauses any other running one.
- `Focused minutes` is saved to one decimal.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the single place to rename properties.** Change the `name` of a property to the name in the user's database; never change the key on the left. Types must match.
- To reuse an existing database, pass its id: `TASKS_DATA_SOURCE_ID=<id> npm run setup`. A database id (from the database URL) works when the database has one data source; otherwise pass the data source id (`ntn datasources resolve <database-id>` lists them).
- Setup checks every property the manifest declares. A **missing** property is added with the type and options in the table (never renamed, retyped or removed). A property with the **wrong type** stops setup with a message naming it; fix it in Notion or point the manifest at another property. Run `npm run setup -- --check` first to see what would change without changing anything.
- All 13 properties are required for the block to load (a custom block cannot load until every declared property is bound). If the user does not want one, remove it from the manifest and from the code that reads it (`blocks/today/src/task.ts`, `store.ts`), then run `npm run check`.
- **Option names live in the code, not the manifest.** The block writes the status names `Not started`, `In progress`, `Done` (`blocks/today/src/task.ts`, `store.ts`) and the session names `Running`, `Paused`, `Finished` (`blocks/today/src/session.ts`). Setup adds missing `Session` options. Notion's API cannot add status options: if the user's Status uses other names, either add these three in Notion or change the strings in those files.
- **Time zone.** "Today" and the times written to Notion use the viewer's browser time zone. To make everyone share one zone, set `ZONE` in `blocks/today/src/dates.ts` to an IANA name such as `"America/New_York"`.
- **Grants** (shown to each viewer in Notion's access review): read, add and edit pages in Tasks. Add a task needs `page.insert`; everything else needs `page.read` and `page.update`.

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
ntn workers deploy --name today                 # first deploy; later deploys: ntn workers deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup   # new Tasks database on that page
# or: TASKS_DATA_SOURCE_ID=<id> npm run setup   # reuse an existing Tasks database
npm run seed                                    # optional: six invented sample tasks, dated today
```

`npm run setup` creates or checks the database, saves the ids to `.notion-ids.json` (git-ignored), and binds the deployed block definition to the database (`PATCH v1/custom_block_definitions/<id>` with `property_ids_by_key`). It is safe to re-run. If you run it before deploying, it prepares the database and tells you to deploy and run it again. `npm run setup -- --seed` does setup and seed in one go.

Add it in Notion:

1. On any page, type `/today` and pick **Today**. Or from this folder: `ntn workers customblocks make --key today --target <page id or URL> --json`.
2. On first load, each viewer sees **Review access** listing the Tasks database (read and edit). They click **Allow** once.
3. Viewers also need access to the Tasks database itself. Custom block access does not grant data access.

Local preview without Notion:

```bash
npm run dev    # writes sample rows to data/ (git-ignored), then runs: ntn workers customblocks dev
```

Open the printed dev shell URL. The sample data is local; nothing reaches Notion. To try the block on real data, paste the block's local URL into **Local preview** in the block's settings in Notion (edits there are saved to the workspace).

## Known limits

- No break timer between sessions.
- A 45 second session shows as 0.8 focused minutes (one decimal).
- The list shows up to 200 open and 200 recently finished tasks and says so when there are more.
- Notion's side peek lists properties alphabetically, so Status sits near the bottom.
- When the block has focus, Escape does not close a side peek opened from it; use the `»` button.
- Tested in Chrome on desktop. The Notion desktop app and mobile were not tested.
- Custom blocks do not render on published Notion Sites.

## Files

- `src/index.ts`: the Worker and the block declaration (key and slash command `today`, grants).
- `src/manifest.ts`: the properties the block needs.
- `blocks/today/`: the React block. `src/task.ts` maps rows to tasks and back, `src/session.ts` is the timer, `src/store.ts` queries and saves.
- `scripts/setup.mjs`, `scripts/seed.mjs`, `scripts/sample.mjs`: setup, sample rows in Notion, sample rows for the dev shell.
- `scripts/tasks-schema.mjs`, `scripts/notion.mjs`, `scripts/seed-tasks.mjs`: shared with the Energy, Grove and Daylight folders, identical there.
