# What moves this objective: notes for an AI agent

You are setting up a Notion custom block. Read this file top to bottom before you change anything in the user's
workspace. Ask the user before you create databases in it, bind the block to databases they already use, or change
the page layout of their Objectives database.

## What it is

A **layout module**: it sits in the page layout of the Objectives database, so it appears on every objective's page
(full page and side peek). It shows that objective's progress, how far through the quarter you are compared with
it, and its key results ranked by the points they can still add ("most to win first"). Click a key result, drag its
bar or type a new actual to see what it would do to the objective, and save a check-in. The key result row is
updated and a check-in row is added.

It shares its three databases with the [OKR visualiser](../okr-visualiser/), a page block that shows all objectives
at once.

## The data structure

Three databases. Both OKR blocks in this repo use exactly this schema: [OKR visualiser](../okr-visualiser/) and
[What moves this objective](../what-moves-this-objective/). Set them up once, and either block can use them.
`scripts/schema.mjs` is the machine-readable version (it is identical in both folders).

```
Objectives  1 ──< many  Key results  1 ──< many  Check-ins
            "Key results" ↔ "Objective"     "Check-ins" ↔ "Key result"
```

Both relations are two-way. The block reads the side on the child: `Key results → Objective` and
`Check-ins → Key result`. The other side ("Key results" on Objectives, "Check-ins" on Key results) is what Notion
adds automatically; only the Objectives rollups use it.

In the tables, **key** is the semantic key in `src/manifest.ts`. "R" = the block reads it, "W" = the block writes it,
"–" = not used. A key in brackets is not declared in that block's manifest, so that block does not need it.

### Objectives

| Property | Type | Key | Visualiser | What moves | Notes |
|---|---|---|---|---|---|
| Objective | title | `name` | R | R | |
| Owner | text (rich_text) | `owner` | R | (–) | Shown under the name. A Person property will not do: see "Adapting". |
| Quarter | select | `quarter` | R | R | Values like `Q4 2026` (`Q1`–`Q4`, space, year). No fixed options: setup creates none, the seed adds the current quarter. |
| Weight | number | `weight` | R | (–) | The objective's weight in the overall figure. Relative: any scale. |
| Order | number | `order` | R | (–) | Sort order of the objectives in the visualiser. |
| Key results | relation → Key results | – | – | – | The other side of `Key results → Objective`. |
| Weighted total | rollup | – | – | – | Key results → Weight × progress, **Sum**. |
| Weight total | rollup | – | – | – | Key results → Weight, **Sum**. |
| Progress % | formula | – | – | – | `if(prop("Weight total") == 0, 0, round(prop("Weighted total") * 10 / prop("Weight total")) / 10)` |

### Key results

| Property | Type | Key | Visualiser | What moves | Notes |
|---|---|---|---|---|---|
| Key result | title | `name` | R | R | |
| Objective | relation → Objectives (two-way, other side "Key results") | `objective` | R | R | One objective per key result. |
| Owner | text (rich_text) | `owner` | R | (–) | |
| Unit | text (rich_text) | `unit` | R | R | Shown after numbers: "riders", "%", "min". May be empty. |
| Direction | select: `Higher is better` (blue), `Lower is better` (orange) | `direction` | R | R | Only matters when Start = Target. Empty: lower is better if Target < Start. |
| Start | number | `start` | R | R | The value at the start of the quarter. |
| Actual | number | `actual` | R W | R W | The current value. Written on every check-in. |
| Target | number | `target` | R W | R W | Written on every check-in (the visualiser lets you change it; What moves writes it back unchanged). |
| Weight | number | `weight` | R | R | Weight inside its objective. Relative: any scale. Empty counts as 0. |
| Order | number | `order` | R | R | Sort order of key results inside an objective. |
| Last check-in | date | `lastCheckin` | W | W | Set to today on every check-in. |
| Check-ins | relation → Check-ins | – | – | – | The other side of `Check-ins → Key result`. |
| Progress % | formula | – | – | – | Same rule as the blocks; see "How the percentages are worked out". |
| Weight × progress | formula | – | – | – | `prop("Weight") * prop("Progress %")`. Feeds the Objectives rollup. |

### Check-ins

One row per update of a key result. The blocks add a row on every save and never change or delete one.

| Property | Type | Key | Visualiser | What moves | Notes |
|---|---|---|---|---|---|
| Check-in | title | `name` | W | W | `<key result name>, MM-DD` |
| Key result | relation → Key results (two-way, other side "Check-ins") | `keyResult` | R W | R W | |
| Date | date | `date` | R W | R W | Written with the time and time zone of the save. |
| Actual | number | `value` | R W | R W | The actual saved. |
| Target | number | `target` | R W | R W | The target at that moment, so old points are read against their own target. |
| Progress % | number (not a formula) | `progress` | R W | W | The key result's progress at that moment, worked out by the block. A snapshot: it does not change later. |
| Note | text (rich_text) | `note` | R W | R W | Optional, up to 300 characters. |

The visualiser reads check-ins for the history chart. What moves this objective reads them only to avoid writing the
same check-in twice after a failed save.

### How the percentages are worked out

All of it is in `blocks/<block>/src/rollup.ts` (identical in both blocks, covered by `npm test`). The Notion
formulas above follow the same rules, so Notion and the block show the same figures. `npm run verify` compares them
row by row.

1. **Key result progress**, whole percent:
   `progress = (Actual − Start) ÷ (Target − Start) × 100`, held between 0 and 100, rounded half up.
   - "Lower is better" needs no special case: Target below Start makes the fraction count down
     (Start 14, Target 0, Actual 5 → 64%).
   - Past the target counts as 100, behind the start as 0. The visualiser still says how far past it is.
   - Start = Target: met (100) or not (0). Met means Actual ≤ Target when Direction is "Lower is better",
     otherwise Actual ≥ Target.
   - Empty Start, Target or Actual counts as 0.
2. **Objective progress**, one decimal:
   `progress = Σ (Weight × key result progress) ÷ Σ Weight`, rounded half up to 0.1.
   - Weights are relative. They do not need to add up to 100: weights 1 and 2 give the second key result two thirds.
   - Empty or negative weights count as 0 in the block. (The Notion formula sums them as they are; keep weights ≥ 0.)
   - If all weights are 0, the block shows no figure and says why. The Notion formula shows 0.
   - Equal weights give a plain average of the key results.
3. **Points** (what each key result adds to the objective, shown in both blocks):
   `points = Weight ÷ Σ Weight × progress`, two decimals. Rounding is spread over the rows (largest remainder) so
   the points add up exactly to the figure shown. **To win** = `Weight ÷ Σ Weight × 100 − points`: what a key
   result can still add. What moves this objective ranks key results by this, largest first.
4. **Overall figure** (visualiser only, top left): the objectives of the latest quarter, weighted by the Objectives
   `Weight`, same rule as step 2. Objectives without a weight or without a figure are left out. It is not stored in
   Notion. The latest quarter is the highest year in `Quarter`, then the highest quarter.
5. **Pace**: the share of the quarter that has passed at the end of today, from `Quarter` (for `Q4 2026`: 1 October
   to 31 December 2026). What moves this objective shows `objective progress − share passed` as points ahead of or
   behind an even pace. With a `Quarter` in another format the pace is left out.

"Today" and the check-in time use the viewer's time zone. To use one zone for the whole team, set `TIME_ZONE` in
`rollup.ts`, for example to `"Europe/Berlin"`.

## Adapting it to an existing workspace

`src/manifest.ts` is the one place to rename. Each entry maps a semantic key (used in the code) to a property name
and type in Notion. To use your own databases, point the `name` values at your properties and keep the keys and
types. Setup then creates new databases with your names, or checks your existing ones against them. Do not change
the keys: the code reads and writes by key.

### Reusing your own OKR databases

1. Map each property in the tables above that this block declares (not in brackets) onto one of yours, and set its
   name in `src/manifest.ts`. All declared properties must exist with the declared type: setup checks this and
   names every one that is missing or of the wrong type. Binding needs a property for every declared key.
2. If a property has no counterpart, add it to your database. Sensible defaults for existing rows:

   | Missing in your system | Add | Effect |
   |---|---|---|
   | Start | number, fill with your baseline (often 0) | Progress counts from Start to Target. With Start empty the key result counts as 0. |
   | Key result weights | number `Weight`, all 1 | Objective progress becomes the plain average of its key results. |
   | Objective weights (visualiser) | number `Weight`, all 1 | The overall figure becomes the plain average of the objectives. |
   | Order | number, any values | Only sorts. Rows without a value sort as Notion puts empty values. |
   | Direction | select with `Higher is better` / `Lower is better` | Only matters when Start = Target. Empty falls back to "Target below Start". |
   | Unit, Owner | text, may stay empty | Display only. |
   | Last check-in | date | Written only; nothing reads it. |
   | A Check-ins database | the Check-ins table above | Needed: every save adds a row there. |

3. Run setup with your three data source ids (see "Setup and deploy"). It changes nothing in reused databases: no
   properties, formulas or rows are added unless you also run `npm run seed`.

### Things that need a code change, not just a rename

- **Your progress is already a number or formula** (for example a `Progress` 0–1 or a status). The blocks always
  work it out from Start, Actual and Target, because dragging a new actual must move the bar before anything is
  saved. To use a different rule, change `progressOf` in `rollup.ts` (and `actualAt` for the drag), then keep the
  Notion formula in step and run `npm run verify`.
- **A different objective rule** (for example an unweighted average, or the lowest key result). Change `rollup` in
  `rollup.ts`. Equal weights already give a plain average without code changes.
- **Owner as a Person property.** The blocks read Owner as text. Either add a text Owner (a formula will not do:
  the type must be text), or change the manifest type to `people` and the `text(d, "owner")` read in `data.ts` (a `people` value reads
  as `{ type: "people", people: [{ object, id }] }`, or `restricted: true` with `people: null`).
- **Quarters in another format** (dates, "H2", "FY27 Q1"). Grouping still works on the exact select value, but
  the pace needs `Qn YYYY`. Change `quarterElapsed` in `rollup.ts`.
- **A key result linked to several objectives.** The visualiser counts it under the first related objective only.
  What moves this objective counts it under each objective it is linked to.

### Grants

Each viewer approves these once, on an access card, before the block loads:

| Grant | On | Why |
|---|---|---|
| `page.read` | The containing page | Read the page the module is on once, to learn which objective it is. |
| `page.read` | Objectives, Key results, Check-ins | Read the rows. |
| `page.update` | Key results | Write Actual, Target and Last check-in. |
| `page.insert` | Check-ins | Add one check-in row per save. |

Viewers who can only read the databases see the figures; saving needs edit access to Key results and Check-ins.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public beta.
- Permission to deploy Workers in that workspace, and edit access to the page or databases you will use. Changing
  the Objectives page layout needs edit access to that database.
- Node.js 22.18 or later (the scripts import `src/manifest.ts` directly).
- The block is built on `@notionhq/custom-blocks` 0.10.0 (pinned exactly) and `@notionhq/workers` 0.9.13. In 0.10
  property values are camelCase (`richText`, `multiSelect`), a value the viewer may not see reads as
  `restricted: true` with a null value (the block shows it as empty), and query rows come from `.items`, identified
  by `page.target.pageId`. See `node_modules/@notionhq/custom-blocks/docs/` after `npm ci`.
- The `ntn` CLI, logged in to that workspace: `ntn login`, then `ntn --help` to check.

### Steps (all from this folder)

1. Install and check:

   ```sh
   npm ci
   npm test && npm run check
   ```

2. Deploy the Worker. The first deploy needs a name and writes `workers.json` (git-ignored) so later deploys
   update the same Worker:

   ```sh
   ntn workers deploy --name what-moves-this-objective   # first time
   ntn workers deploy                                    # after that
   ```

3. Create or reuse the databases and bind the block to them. Pick one:

   ```sh
   # New databases (with formulas and rollups) under a page you choose, plus invented sample rows:
   NOTION_PARENT_PAGE_ID=<page id> npm run setup -- --seed

   # Your existing databases (data source ids, not database ids):
   OBJECTIVES_DATA_SOURCE_ID=<id> KEY_RESULTS_DATA_SOURCE_ID=<id> CHECKINS_DATA_SOURCE_ID=<id> npm run setup
   ```

   - A database id is not a data source id. Get the data source id with `ntn datasources resolve <database-id>`.
   - Already set up the OKR visualiser? Reuse its databases:

     ```sh
     OBJECTIVES_DATA_SOURCE_ID=$(node -p 'require("../okr-visualiser/.notion-ids.json").dataSources.objectives') \
     KEY_RESULTS_DATA_SOURCE_ID=$(node -p 'require("../okr-visualiser/.notion-ids.json").dataSources.keyResults') \
     CHECKINS_DATA_SOURCE_ID=$(node -p 'require("../okr-visualiser/.notion-ids.json").dataSources.checkins') \
     npm run setup
     ```

   - Setup records the ids in `.notion-ids.json` (git-ignored). Running it again reuses them, so it is safe to
     repeat, for example after a redeploy or a manifest change.
   - `npm run seed` adds the sample rows later. It skips rows whose title already exists.

4. Add the module to the Objectives page layout in Notion: open any objective, open the page layout editor
   ("Customize layout"), add a module and pick **What moves this objective**, move it to where you want it
   (directly under the title works well) and apply the layout to all pages of the database. One module serves every
   objective: it reads which page it is on.
5. The first time, each viewer sees an access card listing the grants above. Approve it once.
6. Optional: `npm run verify` compares the Notion "Progress %" formulas with the block's own figures.

After a change to `src/manifest.ts` or `src/index.ts`, deploy again and run `npm run setup` again.

### Local preview

`npm run dev` writes sample rows to `data/` and starts the dev shell (`ntn workers customblocks dev`). The dev shell
cannot place the module on an objective's page: its mock "Current page" gets a new id on every run and is never a
row of the sample Objectives, so the module says "This page is not in the Objectives database". Use the dev shell to
check that it builds and loads, and try the module itself in Notion. The logic is covered by `npm test`.

## Known limits and gotchas

- **In a page layout Notion doesn't offer the containing-page approval (custom blocks beta, December 2026).** The module
  reads the page it sits on. On a page, the review card asks for `containing_page` once per page and it works. In a
  database page layout, one shared instance for every row, Notion never offers that approval, and a
  `data_source:objectives` grant does not cover it. So the block also requests `page.read` on `workspace` ("Access all
  pages"): each user approves it once on any objective and the module then works on every row (verified live, December
  2026). Without it the read fails with `grant_required` and the module says so. The objective is still found by the
  page URL, never by an id from the reference.
- **It only works in the Objectives page layout.** On any other page it says the page is not in the Objectives
  database. It finds its objective by the page it is on, not by a setting. Since custom blocks 0.10 the containing
  page reference carries no id, so the module reads that page once and takes the id from the end of its URL
  (`src/pageId.ts`). If Notion gives the page no URL, the module also says it is not an objective. While it reads the
  page again (Notion does this on navigation and when a peek opens as a full page), the last objective stays on
  screen, dimmed and locked, so a half-typed check-in survives a switch from peek to full page.
- **Saving is two writes**: first the key result (Actual, Target unchanged, Last check-in), then the check-in row. If
  the second fails, the module says the key result is saved and the check-in is not, and offers to write it. A retry
  first looks for a check-in with the same minute and actual, so it does not add a second one.
- **Up to 999 key results per objective** are read; with more, a warning says the total is incomplete.
- Rows keep their order while one is open and re-rank when it is closed, so the row you are editing does not jump.
- A trial value that was not saved is dropped when you open another objective.
- The check-in's Progress % is a snapshot from the moment of the save. Editing Actual or Target later in Notion
  does not change old check-ins.
- The pace uses the objective's `Quarter`. Without one, or in another format than `Q4 2026`, the pace line is left
  out.
- Checked inside Notion: full page and side peek, light theme. Dark theme and a 400 px side peek were checked in the
  dev shell only. The Notion desktop and mobile apps were not checked.
