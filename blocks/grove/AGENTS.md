# Grove: setup guide for an AI agent

Read this whole file before you change anything in the user's Notion workspace.

## What it is

Grove is a full-screen place for focused work. Pick one of today's tasks, plant a seed, and a tree grows while you focus. Finish the task and the tree is planted for good: one row in a Grove database, linked to the task. Days with a finished tree build a streak, and you can scroll back through earlier days.

Block type: **custom page**. It fills a whole Notion page (added with `/custom`, then **Custom page**).

It needs two databases: **Tasks** (the same one the Today and Energy blocks in this repo use) and **Grove** (one row per planted tree). A session started in Today continues in Grove and the other way round.

## Data structure

### Tasks (one row per task)

This is the shared Tasks schema of the Today, Energy, Grove and Daylight blocks. Grove needs the 13 properties marked "yes". `Energy` is used only by the Energy block; setup creates it on a new database, but Grove does not need it. Grove adds no property to Tasks.

| Key in `src/manifest.ts` | Property name | Type | Options | Grove needs it | Grove reads | Grove writes |
|---|---|---|---|---|---|---|
| `title` | Task | title | | yes | yes | no |
| `status` | Status | status | Not started, In progress, Done (Notion's defaults) | yes | yes | yes |
| `day` | Day | date (date only) | | yes | yes | no |
| `area` | Area | select | Writing, Design, Planning, Admin, Errands | yes | yes (picks the tree species) | no |
| `note` | Next step | `rich_text` (SDK value `richText`) | | yes | yes | no |
| `order` | Order | number | | yes | yes (sort) | no |
| `energy` | Energy | select | Deep, Steady, Light | no (Energy block) | no | no |
| `focusedMinutes` | Focused minutes | number | | yes | yes | yes |
| `completedAt` | Completed at | date (with time) | | yes | yes | yes |
| `sessionState` | Session | select | Running, Paused, Finished | yes | yes | yes |
| `sessionMinutes` | Session length (min) | number | | yes | yes | yes |
| `sessionSeconds` | Session seconds | number | | yes | yes | yes |
| `sessionStartedMs` | Session started (ms) | number | | yes | yes | yes |
| `sessionStartedAt` | Session started | date (with time) | | yes | no | yes |

A task shows when it is not Done and its `Day` is today or earlier, or when it was completed today. The session is stored on the row exactly as in Today (state, length, banked seconds, exact start in epoch milliseconds), so both blocks show the same timer.

### Grove (one row per planted tree)

| Key in `src/manifest.ts` | Property name | Type | Options / settings | Grove reads | Grove writes |
|---|---|---|---|---|---|
| `name` | Tree for | title | the task's title | yes | yes |
| `planted` | Planted | date (with time) | | yes | yes |
| `minutes` | Minutes | number | focused minutes behind the tree | yes | yes |
| `species` | Species | select | Morrowbloom, Emberel, Silverlin, Fennspire, Hollin, Veilwood | yes | yes |
| `finished` | Finished | checkbox | on: a whole tree that counts for the streak | yes | yes |
| `growth` | Growth | number (percent) | 0 to 1 | yes | yes |
| `waterings` | Waterings | number | | yes | yes |
| `wateredOn` | Last watered | date (date only) | | yes | yes |
| `seed` | Seed | number | shapes the tree | yes | yes |
| `key` | Plant key | `rich_text` (SDK value `richText`) | `<task id>:<day>`, one tree per task and day | yes | yes |
| `task` | Task | relation | one-way, to the Tasks data source | yes | yes |

The relation is **one-way** (`single_property`): Grove points at Tasks, and Tasks gets no new property. No formulas or rollups. The species follows the task's Area: Writing Morrowbloom, Design Emberel, Planning Silverlin, Admin Fennspire, Errands Hollin, anything else Veilwood (`blocks/grove/src/grove.ts`).

Rules worth knowing:

- The streak counts days with a finished tree. A task already done in Today shows a quiet **Plant** offer instead of counting by itself.
- **Task done** always gives a whole tree, even early. **Stop for now** keeps the sapling as it is (`Finished` off, does not count). Under 10 seconds nothing is planted.
- One tree per task and day, found by `Plant key`. The tree is written before the task, so a failed second write loses nothing and a retry finds the same tree.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the single place to rename properties.** Change the `name` of a property to the name in the user's database; never change the key on the left. Types must match.
- Reuse databases by passing their ids: `TASKS_DATA_SOURCE_ID=<id>` and, if the user already has a Grove database, `GROVE_DATA_SOURCE_ID=<id>`. A database id works when the database has one data source; otherwise pass the data source id (`ntn datasources resolve <database-id>`). Anything not passed is created on `NOTION_PARENT_PAGE_ID`.
- Setup checks every property the manifest declares. A **missing** property is added with the type and options in the tables (never renamed, retyped or removed). A property with the **wrong type**, or a Grove `Task` relation that points at another database, stops setup with a message naming it. Run `npm run setup -- --check` first to see what would change without changing anything.
- All declared properties are required for the page to load. To drop one, remove it from the manifest and from the code that reads it (`blocks/grove/src/task.ts`, `grove.ts`), then run `npm run check`.
- **Option names live in the code.** Grove writes the status names `In progress` and `Done`, the session names `Running`, `Paused`, `Finished`, and the species names above. Setup adds missing `Session` and `Species` options. Notion's API cannot add status options: if the user's Status uses other names, add these in Notion or change the strings in `blocks/grove/src/task.ts` and `tasks.ts`.
- **Time zone.** "Today", the streak days and the times written to Notion use the viewer's browser time zone. To make everyone share one zone, set `ZONE` in `blocks/grove/src/dates.ts` to an IANA name.
- **Sky.** The light follows the real sun for one place. Set `LATITUDE` and `LONGITUDE` in `blocks/grove/src/scene/light.ts` to the user's place (the default is central Europe).
- **Grants** (shown to each viewer in Notion's access review): read and edit pages in Tasks; read, add and edit pages in Grove. Grove cannot add tasks.

## Setup and deploy, step by step

Prerequisites:

- A Notion plan that can run Workers (Business or Enterprise). Custom blocks are in public beta, custom pages are in alpha; check with `ntn workers availability --json` that `customBlocksAvailability` is `enabled` and `canCreateWorker` is `true`.
- Node 24 or later (Notion's Workers SDK asks for 24+; `package.json` allows 22.23.4+).
- The `ntn` CLI, logged in to the workspace you want (`ntn login`). Every script here uses your own `ntn` login.
- Your `ntn` user must be able to edit the parent page or the existing databases.
- A browser with WebGL 2 (any current desktop browser).

Steps, from this folder:

```bash
npm ci
npm test && npm run check                       # optional: unit tests and types
ntn workers deploy --name grove                 # first deploy; later deploys: ntn workers deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup   # new Tasks and Grove databases on that page
# or: TASKS_DATA_SOURCE_ID=<id> NOTION_PARENT_PAGE_ID=<page id> npm run setup   # reuse Tasks, new Grove
npm run seed                                    # optional: six invented tasks and five weeks of trees
```

`npm run setup` creates or checks both databases, saves the ids to `.notion-ids.json` (git-ignored), and binds the deployed block definition to both (`PATCH v1/custom_block_definitions/<id>` with `property_ids_by_key`). It is safe to re-run. If you run it before deploying, it prepares the databases and tells you to deploy and run it again. `npm run setup -- --seed` does setup and seed in one go. The seed plants 40 invented trees over the past five weeks, a streak of 12 days up to yesterday, and nothing today.

The Grove database lives on the parent page, not on the custom page: a custom page holds no other blocks.

Add it in Notion:

1. On any page, type `/custom`, choose **Custom page**, then pick **Grove**. It becomes a child page that fills the space under Notion's top bar. Or from this folder: `ntn workers customblocks make --key grove --json` (creates a private custom page and prints its URL; add `--target <page>` to place it under a page).
2. On first load, each viewer sees **Review access** listing Tasks (read and edit) and Grove (read, edit and add pages). They click **Allow** once.
3. Viewers also need access to both databases. Custom block access does not grant data access.

Local preview without Notion:

```bash
npm run dev    # writes sample tasks and trees to data/ (git-ignored), then runs: ntn workers customblocks dev
```

Open the printed dev shell URL. The sample data is local; nothing reaches Notion. The sun button at the top right steps through morning, midday, evening, dusk and night.

## Known limits

- Needs WebGL 2. Without it, the page shows a message instead of the grove.
- On very large screens the block lowers its drawing resolution to stay smooth. Press **F** on the page for a frame-time readout.
- The sound button switches on a quiet ambient sound; it is off by default.
- With a side peek open (**Open its row**), Notion may show scrollbars around the narrowed page.
- Two trees planted in the same minute are ordered by key, so they can swap places.
- Tested in Chrome on desktop, with reduced motion too (the scene stands still and everything still works). The Notion desktop app and phones were not tested.
- Custom blocks do not render on published Notion Sites.

## Files

- `src/index.ts`: the Worker and the block declaration (key and slash command `grove`, grants).
- `src/manifest.ts`: the properties of both databases.
- `blocks/grove/`: the React page. `src/grove.ts` (trees, streak, species), `src/task.ts` and `tasks.ts` (Tasks rows and saving), `src/trees.ts` (Grove rows), `src/scene/` (the WebGL scene).
- `seed/`: the invented tree history used by the seed and the local preview.
- `scripts/setup.mjs`, `scripts/seed.mjs`, `scripts/sample.mjs`, `scripts/grove-schema.mjs`, `scripts/seed-trees.mjs`: setup, sample rows in Notion, sample rows for the dev shell.
- `scripts/tasks-schema.mjs`, `scripts/notion.mjs`, `scripts/seed-tasks.mjs`: shared with the Today, Energy and Daylight folders, identical there.
