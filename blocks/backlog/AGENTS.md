# AGENTS.md: BACKLOG

Instructions for an AI agent (Claude Code, Codex, Notion AI) that sets this block up in a Notion workspace.
Read all of it before you change anything in Notion.

## What it is

BACKLOG is a 1993-style first-person shooter that runs inside Notion: "Yes, it runs." You go down to
sub-basement B7 of an office archive, where the overdue work has come alive, and fight your way to the
INBOX ZERO lift. It has a software raycaster (textured walls, floor and ceiling, coloured light, fog),
sliding doors, a keycard door, one secret, three enemy types, a stapler and a hole punch. Every run that
reaches the lift (and every run that ends early) is saved as a row in a **Runs** database. The fastest
finished runs are the best-times board on the title and stats screens.

All art, the font and the sound are made in code in this folder. Nothing is downloaded at runtime.

Block type: **custom page** (it fills a whole Notion page; add it with `/custom`, then **Custom page**).
It also works as a page block (`/backlog`), but it is made for the full page.

## Data structure

One database. The block is bound to it at definition level, so every copy of the block uses it.

### Runs

| Property | Type | Block reads | Block writes |
|---|---|---|---|
| `Player` | title | yes (names on the board) | the viewer's Notion name, or `Player` if it can't read it |
| `Time (s)` | number | yes (ranking) | run time in seconds, tenths, truncated |
| `Kills` | number | no | enemies defeated |
| `Kills total` | number | no | enemies in the level (13) |
| `Secrets` | number | no | secrets found |
| `Secrets total` | number | no | secrets in the level (1) |
| `Finished` | checkbox | yes (only finished runs rank) | whether the run reached the lift |
| `Autopilot` | checkbox | yes (autopilot runs never rank) | whether the built-in autopilot played (Shift+P) |
| `Played at` | date | no | date and time the run ended |
| `Run key` | rich text | yes (a retry never adds a second row) | a random key per run |

- One row per run. The block only adds rows; it never edits or deletes one.
- The board: rows with `Finished` on and `Autopilot` off, fastest `Time (s)` first, top six shown.
- After it adds a row, the block reads the rows again and only says "Saved to Notion" once the new row
  is there with the right time. If the save fails, the stats screen says why and `R` tries again.
- No relations, formulas, rollups or selects.

Keys in code: `player`, `time`, `kills`, `killsTotal`, `secrets`, `secretsTotal`, `finished`,
`autopilot`, `playedAt`, `runKey`. The block code uses only these keys, never names or ids.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the one place to rename properties.** Each key maps to a property name and type.
  Change the `name`, keep the `type`, redeploy, and run setup again. The block code does not change.
- **Reusing a database you already have:** it needs all ten properties with the types above. Pass its
  data source id to setup (`RUNS_DATA_SOURCE_ID=<id> npm run setup`). Setup checks every property and
  stops with a list of what is missing or has the wrong type.
- **Grants** (in `src/index.ts`): `page.read` and `page.insert` on `data_source:runs`, and `user.read` on
  `current_user` (only to put the viewer's name on their run). Nothing else in the workspace is touched,
  and the block makes no network requests.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public
  beta, custom pages are in alpha. Check with `ntn workers availability --json`: `customBlocksAvailability`
  must be `enabled` and `canCreateWorker` true.
- Node.js 22.18 or newer (the tests and the setup script run TypeScript directly).
- The Notion CLI `ntn`, logged in to that workspace (`ntn login`).

### Steps

Run everything from this folder (`blocks/backlog/`).

1. Install: `npm ci`
2. Check: `npm test && npm run check`
3. Deploy the Worker: `ntn workers deploy --name backlog`
   (the first deploy needs `--name`; later deploys read `workers.json` and must not pass it.)
4. Create the database and bind the block, either
   - new: `NOTION_PARENT_PAGE_ID=<page id> npm run setup`
     creates an inline `Runs` database on that page and sorts its table by `Time (s)`; or
   - existing: `RUNS_DATA_SOURCE_ID=<data source id> npm run setup`
     checks the properties.

   Setup then finds the deployed definition (`ntn workers capabilities list --json`, `state.definitionId`)
   and binds it with `PATCH v1/custom_block_definitions/<id>` and `property_ids_by_key`. Ids are saved
   to `.notion-ids.json` (git-ignored). Running it again is safe.
   If you ran setup before deploying, it creates the database, then stops and asks you to deploy and run
   it again.
5. Sample runs (optional): `npm run seed` adds seven invented runs (six finished, one not), so the board
   has times to beat.
6. Add it in Notion: on the page with the Runs database, type `/custom`, choose **Custom page**, then pick
   **BACKLOG**. It becomes a child page that fills the space under Notion's top bar. The Runs database
   stays on the parent page: a custom page holds no other blocks. Or from this folder:
   `ntn workers customblocks make --key backlog --target <page id or url>`.
7. The first time each person opens it, Notion shows a **Review access** card listing their profile and
   the Runs database. They approve it once. Viewers also need access to the Runs database itself: the
   block does not grant data access.

To find a data source id: `ntn datasources resolve <database id>`, or `ntn api v1/databases/<database id>`
and read `data_sources[0].id`.

### Local preview

`npm run dev` starts Notion's dev shell with the invented runs in `data/runs.json`. Open the printed shell
URL. The dev shell keeps new runs in memory until you reload the preview.

### Commands

| Command | What it does |
|---|---|
| `npm test` | Raycaster, collision, doors and keys, line of sight, enemies, fixed timestep, formatting, board ranking (41 tests; the autopilot plays the level to the lift on three seeds) |
| `npm run check` | Type-checks the Worker and the block |
| `npm run build:block` | Vite build of the block into `blocks/backlog/dist` (deploy runs this for you) |
| `npm run setup` / `npm run seed` | See steps 4 and 5 |
| `npm run dev` | Local dev shell with sample data |
| `node scripts/autorun.mjs [seed]` | Lets the autopilot play the level in Node and prints the result |
| `node scripts/sheet.mjs <png>`, `frame.mjs <dir>`, `screens.mjs <dir>` | Renders textures, 3D views and screens to PNG in Node, no browser |

## How to play

Click to play. W/S or Up/Down move, Left/Right turn, A/D strafe, drag the mouse to turn. Space, Ctrl or
a click fires; 1 and 2 switch weapons; E opens doors and uses things. Esc pauses, M turns the sound on
(it starts off), F shows frame times. Shift+P hands over to the autopilot, which marks the run and keeps
it off the board.

## Code map

- `src/manifest.ts`: data source declaration (names and types). `src/index.ts`: the Worker and block definition.
- `blocks/backlog/src/game/`: the game, with no DOM below `game.ts`.
  `map.ts` the level, `raycast.ts` DDA casting with thin sliding doors, `move.ts` collision,
  `world.ts` the simulation (doors, keys, enemies, weapons, pickups), `loop.ts` the fixed 120 Hz step,
  `render.ts` the software renderer, `art.ts` every texture and sprite, `font.ts` the bitmap font,
  `screens.ts` HUD, title, pause, stats, `sound.ts` synthesised sound, `autopilot.ts` the bot,
  `game.ts` input, modes and the canvas.
- `blocks/backlog/src/runs.ts`: board ranking and the shape of a saved run (tested).
- `blocks/backlog/src/App.tsx`: the live query, the viewer's name and the save with read-back.

## Known limits

- Pointer lock is not available inside a Notion custom block, so turning is by keys or by dragging.
- The game renders at 200 pixels high and scales up with square pixels, on purpose.
- It pauses when the page loses focus or is hidden.
- Every run is a new row. Clear old rows by hand (or filter the view) if the table grows long.
- Viewers who can see the page but not add to the database get "You can view this page but not add
  runs". Their run is not saved.
