# Social scheduler: notes for an AI agent

You are setting up a Notion custom block. Read this file top to bottom before you change anything in the user's
workspace. Ask the user before you create databases in it or bind the block to databases they already use.

## What it is

A **page block** (insert it with the slash command `/social-scheduler` on any page). It is a small LinkedIn
scheduler inside Notion with four screens:

- **Inbox**: signals (ideas, notes, meeting quotes) and video cuts to write from.
- **Write**: the post in a lifelike LinkedIn card. A highlighter shows where LinkedIn cuts the post with "…more"
  (desktop and mobile) and warns when the cut falls mid-sentence. Then **Pick time**, **Post now** or
  **Next slot**.
- **Week**: two weeks of slots with the queued posts. Drag a post to another slot.
- **Published**: posts that went out, with their numbers.

**Sending is simulated.** This folder has no publisher that talks to LinkedIn. A simulated publisher inside the
block answers every send with a receipt that says "Simulated", and marks queued posts as published when their time
comes. Everything else (drafts, signals, slots, the fold, mentions, moving and deleting posts) works on your Notion
data as it is. See "Publishing for real" for where your own publisher would go.

## The data structure

Four databases. Posts relates to Signals (one-way) and to Cuts (two-way).

```
Signals  1 ──< many  Posts  many >── 1  Cuts          Mentions (stands alone)
         "Signal" (one-way)    "Social Cut" ↔ "LinkedIn Posts"
```

In the tables, **key** is the semantic key in `src/manifest.ts` (the code reads and writes by key). Column "Block":
R = the block reads it, W = the block writes it. Column "Publisher": what the simulated publisher (or a real one)
writes.

### Posts

| Property | Type | Key | Block | Publisher | Notes |
|---|---|---|---|---|---|
| Title | title | `title` | R W | | First line of the post, up to 100 characters. |
| Content | text (rich_text) | `content` | R W | | The post. Up to 3,000 characters, saved in 2,000-character runs. |
| Account | select: `Personal` | `account` | R W | | The block lists and acts on `Personal` rows only. New posts get `Personal`. |
| LinkedIn Status | status: `Draft`, `Scheduled`, `Published` | `linkedinStatus` | R W | W | Drafts are `Personal` + `Draft`. New posts get `Draft`. |
| Written By | select | `writtenBy` | W | | New posts get `AUTHOR.first` (see "Adapting"). |
| Send Status | select: `Sending`, `Scheduled`, `Sent`, `Error`, `Unscheduled` | `sendStatus` | R W | W | The block sets `Sending` when you send; the publisher sets the rest. Every row with a Send Status is loaded (Week, Published). |
| Receipt ID | text | `queueId` | R | W | The publisher's id for the queued post (`SIM-…` here). |
| Scheduled For | date with time | `scheduledFor` | R | W | The time the publisher accepted. |
| Schedule Mode | select: `Next slot`, `Exact time`, `Now` | `scheduleMode` | R W | | How the post was sent. |
| Requested Time | date with time | `requestedTime` | R W | | The time picked for `Exact time`. |
| Send Request | text | `sendRequest` | R W | W | A request token (see "Publishing for real"). The publisher clears it when done. |
| Send Error | text | `sendError` | R W | W | Why the last request failed. The block clears it when you send again. |
| Receipt | text | `receipt` | | W | A readable receipt, for the Notion table. The block does not read it. |
| Media | files | `media` | R | | Images, a video or a PDF. "Add media" opens the row so you upload into this property. |
| Signal | relation → Signals (one-way) | `signal` | R W | | Set when you write from a signal. |
| Social Cut | relation → Cuts (two-way, other side "LinkedIn Posts") | `socialCut` | R W | | Set when you write from a cut. The cut's video is then the post's media. |
| Date | date with time | `date` | R | W | When the post went out. |
| URL | url | `url` | R | (real only) | Link to the live post. The simulated publisher leaves it empty. |
| Impressions | number | `impressions` | R | (real only) | Published screen. |
| # Reactions | number | `reactions` | R | (real only) | |
| # Comments | number | `comments` | R | (real only) | |
| Reach | number | `reach` | R | (real only) | |
| Engagement Rate | number (percent) | `engagementRate` | R | (real only) | A fraction: 0.041 shows as 4.1%. |
| Video Views | number | `videoViews` | R | (real only) | Shown for posts with a video. |
| Metrics As Of | date with time | `metricsAsOf` | R | (real only) | When the numbers were read. |

### Signals

| Property | Type | Key | Block | Notes |
|---|---|---|---|---|
| Signal | title | `title` | R W | "Capture" in the Inbox adds a row. |
| Status | status: `Unprocessed`, `In Use`, `Used`, `Archived` | `status` | R W | Writing from a signal sets `In Use`. `Used` and `Archived` are behind "Show used". |
| Captured By | multi-select (`AUTHOR.first`, `Agent`) | `capturedBy` | R W | New signals get `AUTHOR.first`. The Inbox marks yours. |
| Captured Date | date | `capturedDate` | R W | Newest first. |
| Source Type | select: `Manual`, `Meeting`, `Article` (any values) | `sourceType` | R W | New signals get `Manual`. |
| Notes | text | `notes` | R | Shown beside the draft while you write. |
| Source URL | url | `sourceUrl` | R | A link out. |

### Cuts

Short video clips cut from longer videos, ready to post. The block only reads this database; it writes the link
from the post's side ("Social Cut"). If you don't work with video, let setup create it and leave it empty.

| Property | Type | Key | Block | Notes |
|---|---|---|---|---|
| Name | title | `name` | R | |
| Status | select: `Ready to Post`, `Dropped` | `status` | R | The Cuts tab lists `Ready to Post`. A post from a `Dropped` cut shows a warning. |
| Cut ID | text | `cutId` | R | `<video-slug>/<id>`. The slug groups cuts of one video when Video ID is empty. |
| Start | number (seconds) | `start` | R | Where the cut starts in the source video. |
| Length | number (seconds) | `length` | R | |
| Frame | select: `4:5`, `16:9` | `frame` | R | The media box's shape in the card. |
| Summary | text | `summary` | R | |
| Source | url | `source` | R | "Watch the source" link. |
| Lens | select (any values, e.g. `story`, `claim`, `how-to`) | `lens` | R | Shown as a tag. |
| Cut File | url | `cutFile` | R | "Open the cut file" link. The block can't preview video from outside origins. |
| Video ID | text | `videoId` | R | Groups cuts of one source video. |
| Source Hash | text | `finalSha` | R | A hash of the source file the cut came from. A newer cut of the same video with a different hash marks older ones "Stale". |
| LinkedIn Posts | relation → Posts (other side of "Social Cut") | `linkedinPosts` | R | A cut with a post is "Used". |

### Mentions

People and organizations a post can @-mention. Write autocompletes `@Name` from this list; LinkedIn shows the name
without the @.

| Property | Type | Key | Block | Notes |
|---|---|---|---|---|
| Name | title | `name` | R W | Exactly as LinkedIn shows it. |
| Kind | select: `Person`, `Organization` | `kind` | R W | |
| URN | text | `urn` | R W | `urn:li:organization:<number>` or `urn:li:person:<id>`. |
| LinkedIn URL | url | `url` | R W | The page link. |

"Add mention" in Write adds organizations (page link plus the company number). People can't be added from a profile
link, because LinkedIn gives a person's id only to publishing tools: add them as rows by hand with their URN.

### Grants

Each viewer approves these once, on an access card, before the block loads:

| Grant | On | Why |
|---|---|---|
| `page.read` | Posts, Signals, Cuts, Mentions | Read the rows. |
| `page.insert` | Posts, Signals, Mentions | New posts, captured signals, added mentions. |
| `page.update` | Posts, Signals, Cuts | Edit posts and write requests; signal status. (Cuts: the relation from a post.) |
| `page.archive` | Posts | Delete a post (it goes to Notion's trash; Undo brings it back). |

## Adapting it to an existing workspace

`src/manifest.ts` is the one place to rename. Each entry maps a key (used in the code) to a property name and type
in Notion. Point the `name` values at your properties and keep the keys and types. Do not change the keys.
`tests/manifest.test.ts` fails if the code reads a key the manifest no longer declares.

Other settings, each in one place:

| What | Where |
|---|---|
| The author on the LinkedIn card, and the `Written By` / `Captured By` option | `blocks/scheduler/src/author.ts` (`AUTHOR`). Change it before you deploy. |
| Time zone (`TZ`) and posting slots (`SCHEDULE`, weekdays at 09:45) | `blocks/scheduler/src/time.ts`. The tests and seed assume `Europe/Berlin`. |
| Where LinkedIn folds (3 lines, 210 / 140 characters) | `FOLD` in `blocks/scheduler/src/lib/fold.ts` |
| Block height (760px) | `blocks/scheduler/src/additions.css` |

### Reusing databases you already have

1. Map each property in the tables above onto one of yours and set its name in `src/manifest.ts`. Every declared
   property must exist with the declared type. Setup checks this, adds properties that are missing (it never
   renames, retypes or deletes), adds missing select options the block writes, and names every property of the
   wrong type.
2. Status options can't be added through the API. If your status property lacks one the block writes
   (`Draft`/`Scheduled`/`Published` on Posts, `Unprocessed`/`In Use`/`Used`/`Archived` on Signals), setup warns;
   add it in Notion.
3. What is required, what is optional:
   - **Required for the core (write and schedule):** Posts Title, Content, Account, LinkedIn Status, Send Status,
     Schedule Mode, Requested Time, Send Request, Send Error, Scheduled For, Receipt ID, Date.
   - **Display only:** URL and the metrics (empty is fine: the Published screen shows "no numbers"), Media,
     Written By, Receipt.
   - **Cuts and Mentions:** the block needs both databases bound, but they may be empty.
   - **Cuts ↔ Posts:** "LinkedIn Posts" on Cuts must be the other side of the two-way "Social Cut" relation on
     Posts. If you reuse both databases and they aren't linked that way, setup stops and tells you how to fix it in
     Notion.
4. To drop a property entirely, remove its key from `src/manifest.ts` and the `g("<key>")` read in
   `blocks/scheduler/src/data.ts` (the value then reads as empty), run `npm test`, redeploy, rerun setup.

## Setup and deploy

### Prerequisites

- A Notion workspace on a plan that can run Workers (Business or Enterprise). Custom blocks are in public beta.
- Permission to deploy Workers in that workspace, and edit access to the page or databases you will use.
- Node.js 24 for local development and Vitest (the scripts import the TypeScript manifest and seed directly).
- The `ntn` CLI, logged in to that workspace: `ntn login`, then `ntn whoami` to check.

### Steps (all from this folder)

1. Set your name in `blocks/scheduler/src/author.ts` (and the time zone and slots in `time.ts` if needed).
2. Install and check:

   ```sh
   npm ci
   npm test && npm run check && npm run build:block
   ```

3. Deploy the Worker. The first deploy needs a name and writes `workers.json` (git-ignored) so later deploys update
   the same Worker. The deploy builds the block with `npx vite build`.

   ```sh
   ntn workers deploy --name social-scheduler   # first time
   ntn workers deploy                           # after that
   ```

4. Create or reuse the databases and bind the block to them. Pick one:

   ```sh
   # Four new databases on a page you choose, plus invented sample rows:
   NOTION_PARENT_PAGE_ID=<page id> npm run setup -- --seed

   # Your existing databases (data source ids; any you leave out are created on NOTION_PARENT_PAGE_ID):
   POSTS_DATA_SOURCE_ID=<id> SIGNALS_DATA_SOURCE_ID=<id> CUTS_DATA_SOURCE_ID=<id> MENTIONS_DATA_SOURCE_ID=<id> npm run setup

   # Report what is missing, change nothing:
   npm run setup -- --check
   ```

   - A database id with exactly one data source works too. Otherwise get the data source id with
     `ntn datasources resolve <database-id>`.
   - Setup records the ids in `.notion-ids.json` (git-ignored). Running it again reuses them, so it is safe to
     repeat, for example after a redeploy or a manifest change.
   - `npm run seed` adds the sample rows later: 6 signals, 3 cuts, 2 mentions and 9 posts, with times relative to
     now (posts already out, a queue with one free slot, drafts). It only adds rows; run it on empty databases.
     It uploads the two sample images in `seed/images/`.
   - Binding replaces the block's data source bindings with all four databases.

5. Add the block in Notion: on any page, type `/social-scheduler` and pick it. It works best on a full-width page.
   From the CLI: `ntn workers customblocks make --target <page id or URL> --key social-scheduler`.
6. The first time, each viewer sees an access card listing the grants above. Approve it once.

After a change to `src/manifest.ts` or `src/index.ts`, deploy again and run `npm run setup` again. After a change
to the block's code only, deploy again.

### Local preview

```sh
npm run preview
```

Starts Vite with the custom blocks SDK replaced by an in-memory stand-in (`blocks/scheduler/preview/sdk.tsx`)
holding the seed rows. Open the URL it prints. Add `?theme=dark` for the dark theme, `?empty` for no rows. Nothing
is written to Notion; a reload starts over.

## Publishing for real

The original app publishes through a Notion Worker that sends posts to a scheduling service's API. **That Worker is
not part of this folder**, and neither is any code that talks to a scheduling service or LinkedIn. Here is the
contract the block expects, so you can build your own publisher (with Buffer, another scheduler, or LinkedIn's API).

1. **What the block writes.** On every action it writes one update to the post row:
   - `Send Request`: a token `[<action>:]<id>@<requested-at ISO>`. No prefix means `send`. Other actions:
     `unschedule` (back to draft), `reschedule` (new time from Schedule Mode / Requested Time), `retry`, `edit`
     (new Content for a queued post, keep its time and media), `dryrun` (validate only). Parse and format it with
     `blocks/scheduler/src/lib/request.ts`; a publisher may append `;run=<id>@<ISO>` (its claim), `;tries=<n>` and
     `;deferred` (the block then shows "finishing outside Notion").
   - For `send`: `Schedule Mode` (`Next slot`, `Exact time`, `Now`), `Requested Time` (for `Exact time`),
     `Send Status` = `Sending`, an empty `Send Error`, and the confirmed Content.
2. **What the publisher writes back**, to the same row. `blocks/scheduler/src/simulate.ts` is the reference: it
   decides every case in one pure function, and `tests/simulate.test.ts` covers it.
   - Queued: `Send Status` = `Scheduled`, `LinkedIn Status` = `Scheduled`, `Receipt ID`, `Scheduled For` (the time
     the service accepted), `Send Request` cleared, `Send Error` cleared.
   - Published: `Send Status` = `Sent`, `LinkedIn Status` = `Published`, `Date`, and when you have them `URL` and
     the metrics with `Metrics As Of`.
   - Failed: `Send Status` = `Error` (a draft that never got queued), `Send Error` with a short reason, `Send
     Request` cleared. A queued post that couldn't move keeps `Scheduled` and gets only `Send Error`.
   - Back to draft: `Send Status` = `Unscheduled`, `LinkedIn Status` = `Draft`, `Receipt ID` and `Scheduled For`
     cleared.
   The block re-renders from the row through its live query; it never waits for an answer.
3. **Where it runs.** In a Worker in the same workspace (`@notionhq/workers`), with the service's API key stored as
   a Worker secret. It can find work by querying Posts for rows with a non-empty `Send Request` on a schedule, or
   it can expose a webhook that the block calls after each write. The block runs in a sandbox: a webhook call from
   it must be fire-and-forget (`fetch(url, { method: "POST", mode: "no-cors" })`), and the result still arrives
   through the row. You would add that call after the three request writes in `blocks/scheduler/src/data.ts`, and
   the Worker needs a network grant for the service's host.
4. **Mentions.** `resolveMentions` in `blocks/scheduler/src/lib/mentions.ts` turns `@Name` copy into the text
   LinkedIn gets plus the mention spans, from the Mentions rows (read them with `entityFrom`, as the block does).
   `publisherSpan` is the one place to change if your service counts offsets in another unit.
5. **Switch off the simulation.** Remove `<SimulatedPublisher />` from `blocks/scheduler/src/index.tsx`, and
   change the "Simulated" labels in the UI (search for `Simulat` in `blocks/scheduler/src`).

## Known limits and gotchas

- **The simulated publisher runs in the viewer's browser**, inside the block. It answers only while someone has the
  block open. A queued post turns into "Simulated · published" when its time passes while the block is open, or the
  next time someone opens it. Two open copies agree: the receipt id comes from the request id.
- Nothing leaves Notion: no post, no media upload, no metrics. The metrics on the Published screen come only from
  the rows (the sample rows have invented numbers).
- `Account` filters everything: rows without `Personal` don't show as drafts and can't be sent.
- Query limits: 300 drafts, 500 posts with a Send Status, 400 signals, 999 cuts, 500 mentions. Past a limit the
  lists are incomplete; the Cuts tab says so.
- A failed refresh keeps the last good list instead of emptying the screen: Notion can fail a whole query when one
  row's file can't be loaded. A reload fixes it.
- Row navigation passes a dashed ID through `NotionPage.fromId` to `openPage`, including on older hosts.
- The live query can keep delivering a row for a while after it was archived; the block remembers its own deletes
  (`deletes.ts`) so a deleted post doesn't come back on screen.
- Week: drag at most 10 posts before you apply the moves. A post due within 10 minutes can't be moved.
- After "See the week", the block scrolls to the new post. If images above it load late, it can land a little off.
- The block is 760px high and scrolls inside. With Notion's side peek open in a narrow window, the block is cut off
  on the right until the peek closes.
- Video cuts have no preview in the card (the sandbox blocks outside origins); the panel links out to the source and
  the cut file.
- Edits made in Notion while the block is open show up without a reload.
- This folder has not been deployed as is. The same code, with a different Worker name and database names, was
  checked live in Notion in light mode on a default-width page. Dark mode and a full-width page were checked only in
  the local preview. The Notion desktop and mobile apps were not checked.
