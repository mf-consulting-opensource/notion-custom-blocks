# AGENTS.md: Round trips

Instructions for an AI agent (Claude Code, Codex, Notion AI) that sets this block up in a Notion workspace.
Read all of it before you change anything in Notion.

## What it is

Round trips solves the travelling salesman problem per driver: for each driver it finds the shortest round trip
that starts at the driver's depot, visits each of that driver's stops once and comes back. The inputs are two
ordinary Notion databases the user edits, **Drivers** and **Stops**. Each driver gets a card with the visiting
order, the distance of every leg, the total in km and a small drawing of the tour (SVG, no map tiles).

When someone edits the databases (reassigns a stop, moves a location, renames a driver, adds a stop), Notion
pushes the new rows to the block and it recomputes on the spot. No redeploy, no reload. A **Recompute** button
asks Notion for fresh rows by hand.

The block is **read-only**. It never writes to Notion and makes no network requests.

Block type: **page block** (`/round-trips`). Best on a full-width page with the two databases below it, so
people can edit a stop and watch the tour change.

## What the block promises, and what it doesn't

These rules are the point of the block. Keep them if you change it.

- **Assignments are preserved.** A stop is only ever routed for the driver it is assigned to. The block never
  moves a stop to another driver, and one driver's stops never change another driver's tour (tested).
- **Nothing is dropped silently.** Stops that can't be routed are listed under **Not routed** with the reason:
  no driver assigned, the driver no longer exists, more than one driver, no latitude or longitude, a latitude
  or longitude out of range, or a driver whose depot has no usable location.
- **Exact or approximate, said on each card, with the stop count.**
  - **Exact** (up to 12 stops): Held-Karp dynamic programming, which proves the order is the shortest of all
    possible orders.
  - **Approximate** (13 stops or more): nearest neighbour from the depot, improved by 2-opt until no swap
    shortens the tour. Usually close, never longer than the nearest-neighbour start, and never claimed to be the
    shortest. With the sample data, the 14-stop tour is 17.25 km; the exact optimum is 17.13 km.
  - The limit is `EXACT_MAX_STOPS` in `blocks/round-trips/src/solve/plan.ts`. Held-Karp costs about
    2^n · n² steps, so each extra stop roughly doubles the work; 12 is instant on every edit.
- **Distances are straight lines** (great-circle, haversine, mean Earth radius 6371.0088 km), not road
  distances. The block says so under the cards. Road distances would need a routing service and a
  `network.fetch` grant, and the label would have to change with them.

## Data structure

Two databases. The block is bound to both at definition level, so every copy of the block uses them.

### Drivers

| Property | Type | Block reads |
|---|---|---|
| `Name` | title | the card title |
| `Depot` | rich text | the depot's name on the card |
| `Depot latitude` | number | where every tour starts and ends (−90 to 90) |
| `Depot longitude` | number | (−180 to 180) |

### Stops

| Property | Type | Block reads |
|---|---|---|
| `Name` | title | the stop's name in the tour |
| `Driver` | relation → Drivers | which driver's tour the stop belongs to; exactly one driver |
| `Latitude` | number | decimal degrees, −90 to 90 |
| `Longitude` | number | decimal degrees, −180 to 180 |

- Locations are two number columns in decimal degrees (for example 52.5200 and 13.4050).
- The block reads up to 200 drivers and 200 stops, and says so if there are more.
- No formulas, rollups or selects. Other properties on the rows are ignored.

Keys in code: drivers `name`, `depot`, `depotLat`, `depotLng`; stops `name`, `lat`, `lng`, `driver`.
The block code uses only these keys, never names or ids.

## Adapting it to an existing workspace

- **`src/manifest.ts` is the one place to rename properties.** Each key maps to a property name and type.
  Change the `name`, keep the `type`, redeploy, and run setup again. The block code does not change.
- **Reusing databases you already have** (a team list, a customer or delivery list): Drivers needs a title, a
  rich text and two numbers; Stops needs a title, two numbers and a relation to the Drivers database. Pass
  their data source ids to setup (`DRIVERS_DATA_SOURCE_ID=<id> STOPS_DATA_SOURCE_ID=<id> npm run setup`).
  Setup checks every property, and that `Driver` relates to the Drivers data source, and stops with a list of
  what is missing or wrong. You can also reuse one and let setup create the other on `NOTION_PARENT_PAGE_ID`.
- **Addresses instead of coordinates:** the block doesn't geocode. Add the two number columns and fill them
  once (by hand, from a map, or with an automation); the block reads only the numbers.
- **Grants** (in `src/index.ts`): `page.read` on `data_source:drivers` and `data_source:stops`. Nothing else.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public beta.
  Check with `ntn workers availability --json`: `customBlocksAvailability` must be `enabled` and
  `canCreateWorker` true.
- Node.js 22.18 or newer (the tests and the setup script run TypeScript directly).
- The Notion CLI `ntn`, logged in to that workspace (`ntn login`).

### Steps

Run everything from this folder (`blocks/round-trips/`).

1. Install: `npm ci`
2. Check: `npm test && npm run check`
3. Deploy the Worker: `ntn workers deploy --name round-trips`
   (the first deploy needs `--name`; later deploys read `workers.json` and must not pass it.)
4. Add the block to the page first, so it sits above the databases:
   `ntn workers customblocks make --key round-trips --target <page id or url>` (or type `/round-trips` on the page).
5. Create the databases and bind the block, either
   - new: `NOTION_PARENT_PAGE_ID=<page id> npm run setup`
     creates inline `Drivers` and `Stops` databases on that page and groups the Stops table by driver; or
   - existing: `DRIVERS_DATA_SOURCE_ID=<id> STOPS_DATA_SOURCE_ID=<id> npm run setup`
     checks the properties.

   Setup then finds the deployed definition (`ntn workers capabilities list --json`, `state.definitionId`)
   and binds it with `PATCH v1/custom_block_definitions/<id>` and `property_ids_by_key`, then reads the
   binding back. Ids are saved to `.notion-ids.json` (git-ignored). Running it again is safe.
   If you ran setup before deploying, it creates the databases, then stops and asks you to deploy and run it
   again.
6. Sample data (optional): `npm run seed` adds an invented bakery: 3 drivers with their depots in Berlin, 6, 8
   and 14 stops (so two tours are exact and one is approximate), one stop without a driver and one without a
   location.
7. The first time each person opens the page, Notion shows a **Review access** card listing the two
   databases (read). They approve it once. Viewers also need access to the databases themselves: the block
   does not grant data access.

To find a data source id: `ntn datasources resolve <database id>`, or `ntn api v1/databases/<database id>`
and read `data_sources[0].id`.

### Local preview

`npm run dev` starts Notion's dev shell with the invented drivers and stops in `data/`. Open the printed shell
URL.

### Commands

| Command | What it does |
|---|---|
| `npm test` | The solver (13 tests): a convex polygon's known optimum, exact against brute force up to 8 stops, approximate never shorter than exact at 12 stops and never longer than its start, assignment isolation, 0/1/2 stops, duplicates, a stop at the depot, every not-routed reason, the 12/13 threshold, the antimeridian |
| `npm run check` | Type-checks the Worker and the block |
| `npm run build:block` | Vite build of the block into `blocks/round-trips/dist` (deploy runs this for you) |
| `npm run setup` / `npm run seed` | See steps 5 and 6 |
| `npm run dev` | Local dev shell with sample data |

## Code map

- `src/manifest.ts`: data source declarations (names and types). `src/index.ts`: the Worker and block definition.
- `blocks/round-trips/src/solve/`: the solver, no Notion and no DOM.
  `geo.ts` haversine and coordinate checks, `exact.ts` Held-Karp, `approx.ts` nearest neighbour and 2-opt,
  `plan.ts` drivers + stops → one tour per driver and the not-routed list (with a per-driver cache, so a
  change to one driver leaves the others' tours as the very same objects), `draw.ts` the projection for the
  drawing (longitudes unwrapped around the depot, so a tour across the antimeridian stays together).
- `blocks/round-trips/src/read.ts`: query rows → solver input. `App.tsx`: the two live queries and the page.
  `TourCard.tsx`: one driver's card and drawing.
- `test/solve.test.ts`: the tests above. `scripts/setup.mjs`: setup. `scripts/sample-data.mjs`: the invented rows.

## Known limits

- Straight-line distances only, as above. One vehicle per driver, no time windows, capacities or traffic.
- A stop with two drivers is not split or duplicated; it is listed as not routed until one driver is removed.
- When a driver row is deleted, Notion may clear the relation on its stops; they then show as "no driver
  assigned" rather than "its driver no longer exists". Either way they are listed, not routed.
- Above 200 drivers or 200 stops, only the first 200 are read (the block says so). Raise `LIMIT` in
  `App.tsx` up to Notion's 999 per query if you need more.
