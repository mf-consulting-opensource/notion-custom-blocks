# AGENTS.md: Wick (arcade)

Instructions for an AI agent (Claude Code, Codex, Notion AI) that sets this block up in a Notion workspace.
Read all of it before you change anything in Notion.

## What it is

Wick is a one-button flying game. A small lamplighter bird flies between chimneys, and every gap it gets
through lights a string of paper lanterns. The most lanterns lit in one flight is saved to the player's row
in a **Scores** database, and the rest of the rows act as a leaderboard of rivals.

Block type: **page block** (a custom block you insert on a page with a slash command). Put the Scores
database on the same page, under the block, and the table works as a live leaderboard.

## Data structure

One database. The block is bound to it at definition level, so every copy of the block uses it.

### Scores

| Property | Type | Options | Block reads | Block writes |
|---|---|---|---|---|
| `Pilot` | title | | yes (names on the leaderboard) | only when it creates the player row: `You` |
| `Lanterns lit` | number | plain number | yes (best score, ranking) | yes, the new best |
| `Set on` | date | | no | yes, date and time of the new best |
| `Role` | select | `Player`, `Rival` | yes (finds the row with `Player`) | only when it creates the player row: `Player` |

- One row per pilot. Exactly one row should have Role `Player`. That row is the player's. If there is
  none, the block creates it (`You`, `Player`) on the first save. If there are several, it uses the one
  with the highest score.
- Every other row is a rival. The block only reads them, to show "3rd of 6. Next: Bram Tansy, 16".
- No relations, formulas or rollups.
- The block writes only when a flight beats the stored best. It reads the row again before writing, so
  a lower score never overwrites a higher one.

Keys in code: `pilot`, `lit`, `setOn`, `role`. The block code uses only these keys, never names or ids.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the one place to rename properties.** Each key maps to a property name and type.
  To use your own names (say `Player name` instead of `Pilot`), change the `name` there, keep the `type`,
  redeploy, and run setup again. The block code does not change.
- **Reusing a database you already have:** it needs a title property, a number property, a date property
  and a select property, matching the names in the manifest. Pass its data source id to setup
  (`SCORES_DATA_SOURCE_ID=<id> npm run setup`). Setup checks every property and stops with a list of what
  is missing or has the wrong type. All four are required:
  - without the number, there is no score to read or save;
  - without the select, the block can't tell the player's row from the rivals;
  - without the title, rows have no names;
  - without the date, the save fails, because the block writes it together with the score.
- **The option and title values** `Player` and `You` are constants at the top of
  `blocks/wick/src/useScores.ts` (`PLAYER_ROLE`, `PLAYER_NAME`). Change them there if your select uses
  another word. `Rival` is only a label: any other option, or none, counts as a rival.
- **Grants** (in `src/index.ts`): `page.read`, `page.insert` and `page.update` on `data_source:scores`.
  `page.insert` is only needed to create the player row. Nothing else in the workspace is touched, and the
  block makes no network requests.
- **One player row for everyone.** Everyone who opens the page plays as the same `You` row. For a
  per-person leaderboard you would have to change `useScores.ts` (for example, look up the row by the
  viewer's name). That is not built.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public
  beta. Check with `ntn workers availability`: `customBlocksAvailability` must be `enabled` and
  `canCreateWorker` true.
- Node.js 22.18 or newer (the tests and the setup script run TypeScript directly).
- The Notion CLI `ntn`, logged in to that workspace (`ntn login`).

### Steps

Run everything from this folder (`blocks/arcade/`).

1. Install: `npm ci`
2. Check: `npm test && npm run check`
3. Deploy the Worker: `ntn workers deploy --name arcade`
   (the first deploy needs `--name`; later deploys read `workers.json` and must not pass it.)
4. Create the database and bind the block, either
   - new: `NOTION_PARENT_PAGE_ID=<page id> npm run setup`
     creates an inline `Scores` database on that page, sorts its table by `Lanterns lit`, and adds the
     `You` row; or
   - existing: `SCORES_DATA_SOURCE_ID=<data source id> npm run setup`
     checks the properties and adds the `You` row if no row has Role `Player`.

   Setup then finds the deployed definition (`ntn workers capabilities list --json`, `state.definitionId`)
   and binds it with `PATCH v1/custom_block_definitions/<id>` and `property_ids_by_key`. Ids are saved
   to `.notion-ids.json` (git-ignored). Running it again is safe.
   If you ran setup before deploying, it creates the database, then stops and asks you to deploy and run
   it again.
5. Sample rivals (optional): `npm run seed` adds five invented rival rows, so there is someone to beat.
6. Add it in Notion: on the page with the database, type `/arcade` above the table. Or:
   `ntn workers customblocks make --key arcade --target <page id or url>`.
7. The first time each person opens the block, Notion shows a **Review access** card listing the Scores
   database. They approve it once. Viewers also need access to the Scores database itself: the block
   does not grant data access.

To find a data source id: `ntn datasources resolve <database id>`, or `ntn api v1/databases/<database id>`
and read `data_sources[0].id`.

### Local preview

`npm run dev` starts Notion's dev shell with the invented rows in `data/scores.json`. Open the printed
shell URL. Saves go to a local copy (`data/worker_scores.json`, git-ignored), not to Notion.

### Commands

| Command | What it does |
|---|---|
| `npm test` | Game physics, course, collision, pause, save rules (17 tests; an automatic pilot flies 200 generated courses) |
| `npm run check` | Type-checks the Worker and the block |
| `npm run build:block` | Vite build of the block into `blocks/wick/dist` (deploy runs this for you) |
| `npm run setup` / `npm run seed` | See step 4 and 5 |
| `npm run dev` | Local dev shell with sample data |

## How to play

Click **Fly**, then press Space, Up or click the sky to flap. Each gap lights a string of lanterns. Hit a
chimney, a lantern string or the ground and the flight ends. `P` pauses. Sound is off at the start; the
button at the top right turns it on.

## Code map

- `src/manifest.ts`: data source declaration (names and types). `src/index.ts`: the Worker and block definition.
- `blocks/wick/src/game.ts`: physics, course, collision. Fixed 120 Hz steps, no DOM, so it plays the same on 60 and 120 Hz screens.
- `blocks/wick/src/scores.ts`: ranking and the save sequence, with Notion behind a small interface (tested).
- `blocks/wick/src/useScores.ts`: the live query and the writes to Notion.
- `blocks/wick/src/render.ts`, `sound.ts`, `App.tsx`: drawing, synthesised sound, screens and input.

## Known limits

- One shared player row, not one per viewer (see above).
- If Notion never answers a save, the card shows "Saving…" for up to 30 seconds (the SDK timeout), then
  "not saved" with a **Save again** button. An unsaved best is kept in the browser for 12 hours and offered
  again on the next visit if it still beats the stored score.
- Viewers who can see the page but not edit the database get "You can view this page but not edit the
  scores." Their score is not saved.
- The game pauses when the block loses focus or scrolls out of view. Clicking the empty page margin does
  not take focus away, so the game keeps running.
- Space and Up are captured inside the block so the Notion page does not scroll while you play.
- The colours are fixed and ignore Notion's light and dark theme.
- The leaderboard query reads up to 999 rows. With more, the rank is not shown.
- Not tested: touch screens, the Notion desktop and mobile apps.
