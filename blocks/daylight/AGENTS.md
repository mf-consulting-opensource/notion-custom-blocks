# Daylight: setup guide for an AI agent

Read this whole file before you change anything in the user's Notion workspace.

## What it is

Daylight is a calm start page for the day. A full-bleed landscape (a different one each day), the time, "Good morning, <first name>", the weather for one place, and **Today's focus**: the one task that matters most today. A frosted column on the right lists **Today** (open tasks planned for today or earlier, overdue ones softly marked, then what was finished today) and **This week** (open tasks for the next six days, grouped by day). The viewer can tick a task done or undo it, choose today's focus from suggestions or from a row, and open a task's row in a side peek. Below 900 px wide the column becomes a sheet behind a "Today · N open" button.

Block type: **custom page**. It fills a whole Notion page (added with `/custom`, then **Custom page**).

It needs two databases: **Tasks** (the same one the Today, Energy and Grove blocks in this repo use) and **Focus** (one row per day). A task done in Today shows as done here and the other way round.

## Data structure

### Tasks (one row per task)

This is the shared Tasks schema of the Today, Energy, Grove and Daylight blocks. Daylight needs the 13 properties marked "yes". `Energy` is used only by the Energy block; setup creates it on a new database, but Daylight does not need it. Daylight adds no property to Tasks.

| Key in `src/manifest.ts` | Property name | Type | Options | Daylight needs it | Daylight reads | Daylight writes |
|---|---|---|---|---|---|---|
| `title` | Task | title | | yes | yes | no |
| `status` | Status | status | Not started, In progress, Done (Notion's defaults) | yes | yes | yes (Done, and Not started on undo) |
| `day` | Day | date (date only) | | yes | yes (Today and This week) | no |
| `area` | Area | select | Writing, Design, Planning, Admin, Errands | yes | yes (shown under the title) | no |
| `note` | Next step | `rich_text` (SDK value `richText`) | | yes | yes | no |
| `order` | Order | number | | yes | yes (sort) | no |
| `energy` | Energy | select | Deep, Steady, Light | no (Energy block) | no | no |
| `focusedMinutes` | Focused minutes | number | | yes | yes | yes (banks a running session on done) |
| `completedAt` | Completed at | date (with time) | | yes | yes | yes |
| `sessionState` | Session | select | Running, Paused, Finished | yes | yes | yes (cleared on done) |
| `sessionMinutes` | Session length (min) | number | | yes | yes | yes (cleared on done) |
| `sessionSeconds` | Session seconds | number | | yes | yes | yes (cleared on done) |
| `sessionStartedMs` | Session started (ms) | number | | yes | yes | yes (cleared on done) |
| `sessionStartedAt` | Session started | date (with time) | | yes | no | yes (cleared on done) |

Daylight has no focus timer of its own, but it completes a task exactly as Today does: Status Done, `Completed at` now, the minutes of a running session added to `Focused minutes`, and the session cleared. Undo sets Status back to Not started and empties `Completed at`.

### Focus (one row per day)

| Key in `src/manifest.ts` | Property name | Type | Options / settings | Daylight reads | Daylight writes |
|---|---|---|---|---|---|
| `title` | Focus | title | the focus task's title | yes | yes |
| `day` | Day | date (date only) | | no | yes |
| `dayKey` | Day key | `rich_text` (SDK value `richText`) | `YYYY-MM-DD`, how the row for a day is found | yes | yes |
| `task` | Task | relation | one-way, to the Tasks data source | yes | yes |
| `setAt` | Set at | date (with time) | when the focus was chosen | yes | yes |

The relation is **one-way** (`single_property`): Focus points at Tasks, and Tasks gets no new property. No formulas or rollups.

Rules worth knowing:

- One focus row per day, found by `Day key`. Choosing again that day updates the same row instead of adding one. If two rows ever exist for a day, the one with the latest `Set at` wins.
- With no row for today, the page asks "What matters most today?" and offers the first three open tasks. When the focus task is done, it offers three next ones.
- If the focus task is deleted or moved to another day, the focus line keeps its title and drops the actions.
- Old focus rows stay as a small history; nothing deletes them.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the single place to rename properties.** Change the `name` of a property to the name in the user's database; never change the key on the left. Types must match.
- Reuse databases by passing their ids: `TASKS_DATA_SOURCE_ID=<id>` and, if the user already has a Focus database, `FOCUS_DATA_SOURCE_ID=<id>`. A database id works when the database has one data source; otherwise pass the data source id (`ntn datasources resolve <database-id>`). Anything not passed is created on `NOTION_PARENT_PAGE_ID`.
- Setup checks every property the manifest declares. A **missing** property is added with the type and options in the tables (never renamed, retyped or removed). A property with the **wrong type**, or a Focus `Task` relation that points at another database, stops setup with a message naming it. Run `npm run setup -- --check` first to see what would change without changing anything.
- All declared properties are required for the page to load. To drop one, remove it from the manifest and from the code that reads it (`blocks/daylight/src/task.ts`, `focus.ts`), then run `npm run check`.
- **Option names live in the code.** Daylight writes the status names `Done` and `Not started`. Setup adds missing `Session` options. Notion's API cannot add status options: if the user's Status uses other names, add these in Notion or change the strings in `blocks/daylight/src/task.ts` and `tasks.ts`.
- **Place and time zone** are in `blocks/daylight/src/config.ts`: `PLACE` (label, latitude, longitude) for the weather, and `ZONE` (an IANA name, default `Europe/Berlin`) for the clock, the greeting, what counts as "today" and the times written to Notion. Every viewer sees that zone. Change them, then deploy again.
- **Pictures.** The landscape pictures are not in the repo. Without them each scene shows its gradient (credit line "gradient"). To add them, see "Landscape pictures" below.
- **Grants** (shown to each viewer in Notion's access review): read and edit pages in Tasks; read, add and edit pages in Focus; the viewer's own profile (for the first name in the greeting); and network access to `https://api.open-meteo.com` (weather). Daylight cannot add tasks.

## Setup and deploy, step by step

Prerequisites:

- A Notion plan that can run Workers (Business or Enterprise). Custom blocks are in public beta, custom pages are in alpha; check with `ntn workers availability --json` that `customBlocksAvailability` is `enabled` and `canCreateWorker` is `true`.
- Node 24 or later (Notion's Workers SDK asks for 24+; `package.json` allows 22.23.4+).
- The `ntn` CLI, logged in to the workspace you want (`ntn login`). Every script here uses your own `ntn` login.
- Your `ntn` user must be able to edit the parent page or the existing databases.

Steps, from this folder:

```bash
npm ci
npm test && npm run check                       # optional: unit tests and types
GEMINI_API_KEY=<key> npm run scenes             # optional: the landscape pictures (see below)
ntn workers deploy --name daylight              # first deploy; later deploys: ntn workers deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup   # new Tasks and Focus databases on that page
# or: TASKS_DATA_SOURCE_ID=<id> NOTION_PARENT_PAGE_ID=<page id> npm run setup   # reuse Tasks, new Focus
npm run seed                                    # optional: invented tasks for today and the next four days
```

`npm run setup` creates or checks both databases, saves the ids to `.notion-ids.json` (git-ignored), and binds the deployed block definition to both (`PATCH v1/custom_block_definitions/<id>` with `property_ids_by_key`). It is safe to re-run. If you run it before deploying, it prepares the databases and tells you to deploy and run it again. `npm run setup -- --seed` does setup and seed in one go. The seed adds six invented tasks dated today (one already done) and four open ones dated one to four days ahead; tasks whose title is already there are skipped. It leaves Focus empty.

The Focus database lives on the parent page, not on the custom page: a custom page holds no other blocks.

Add it in Notion:

1. On any page, type `/custom`, choose **Custom page**, then pick **Daylight**. It becomes a child page that fills the space under Notion's top bar. Or from this folder: `ntn workers customblocks make --key daylight --json` (creates a private custom page and prints its URL; add `--target <page>` to place it under a page).
2. On first load, each viewer sees **Review access** listing their profile, Tasks (read and edit), Focus (read, edit and add pages) and `api.open-meteo.com`. They click **Allow** once.
3. Viewers also need access to both databases. Custom block access does not grant data access.

Local preview without Notion:

```bash
npm run dev    # writes sample tasks and an empty Focus to data/ (git-ignored), then runs: ntn workers customblocks dev
```

Open the printed dev shell URL. The sample data is local; nothing reaches Notion. The weather is fetched live from Open-Meteo.

## Landscape pictures

The eight scenes are listed in `blocks/daylight/scenes/scenes.json` (key, title, accent colour, gradient). The pictures are generated with Google's Gemini image model using the user's own API key, and are not part of the repo (`blocks/daylight/scenes/*.webp` is git-ignored).

```bash
GEMINI_API_KEY=<key> npm run scenes                  # every scene without pictures yet
GEMINI_API_KEY=<key> npm run scenes -- alpine-lake   # only these scenes, regenerated
GEMINI_API_KEY=<key> npm run scenes -- --force       # all scenes, regenerated
```

- Needs `cwebp` on the PATH for the WebP conversion (macOS `brew install webp`, Debian/Ubuntu `apt install webp`).
- Writes `<key>-2560.webp` and `<key>-1280.webp` per scene into `blocks/daylight/scenes/`. The build picks up whatever is there; a scene without pictures keeps its gradient.
- The prompts are in `scripts/scene-prompts.json`, plus a shared style line in `scripts/scenes.mjs`. To add a scene, add it to both `scenes.json` and `scene-prompts.json`.
- `GEMINI_IMAGE_MODEL` picks another image model, `IMAGE_SIZE` (`1K`, `2K`, `4K`, default `4K`) the size asked for. The key is read from the environment only. Generating costs money on the user's Google account; ask before running it.
- Look at every picture before deploying. The page's text sits on the lower left and the column on the right, so busy detail there reads badly; generate that scene again.
- After generating, deploy again (`ntn workers deploy`): the pictures are bundled with the block.

## Known limits

- The weather is for one fixed place, not the viewer's location: Notion's frame does not allow geolocation. If the network grant is not approved or the request fails, the badge shows "Weather off"; an older reading (up to six hours) is shown with its time.
- The scene changes once a day in `ZONE`; the arrow in the credit line steps to the next one for the visit.
- A side peek lies over the page, so the right part is covered while a row is open. That is Notion's behaviour.
- Opening a row uses the page reference the Tasks query returned, which the Tasks grant covers. Opening by a bare page id would need a separate page read grant.
- Shows up to 100 open and 100 recently done tasks; a note appears if there are more.
- Tested in Chrome on desktop, and in the local dev shell from 700x450 to 2500x1400. The Notion desktop app, phones and dark mode were not tested (the page has one fixed theme over the picture).
- Custom blocks do not render on published Notion Sites.

## Files

- `src/index.ts`: the Worker and the block declaration (key and slash command `daylight`, grants).
- `src/manifest.ts`: the properties of both databases.
- `blocks/daylight/`: the React page. `src/config.ts` (place and time zone), `src/day.ts` (greeting, Today and This week), `src/task.ts` and `tasks.ts` (Tasks rows and saving), `src/focus.ts` and `focusStore.ts` (the Focus row), `src/weather.ts` and `useWeather.ts` (Open-Meteo and its cache), `src/scenes.ts` and `pick.ts` (the scene of the day), `scenes/scenes.json`.
- `scripts/setup.mjs`, `scripts/seed.mjs`, `scripts/seed-week.mjs`, `scripts/focus-schema.mjs`, `scripts/sample.mjs`: setup, sample rows in Notion, sample rows for the dev shell.
- `scripts/scenes.mjs`, `scripts/scene-prompts.json`: the picture generator.
- `scripts/tasks-schema.mjs`, `scripts/notion.mjs`, `scripts/seed-tasks.mjs`: shared with the Today, Energy and Grove folders, identical there.
