# Notion custom blocks

Thirteen Notion custom blocks you can copy, adapt and deploy to your own workspace: a task manager where focused work grows
into trees, a calm start page for the day, OKRs you can drag, a waterfall plan that shows what slips, a social media
scheduler, invoices and contracts, a small arcade game, a 1993-style shooter, and the shortest
round trip for each driver.

**What custom blocks are.** A custom block is your own web app living inside Notion: a React front end packaged and
deployed by a Notion Worker, which reads and writes ordinary Notion databases in the viewer's browser and respects their
permissions. It can sit on a page, fill a whole page, be a custom view of a database, or a module in a database's page
layout. Your data stays in plain Notion databases, so agents, automations and other views keep working with it.

## The blocks

| Block | What it does | Type |
|---|---|---|
| [Today](blocks/today/) | A calm daily task list with a focus timer saved on the task row. | Page block |
| [Energy](blocks/energy/) | Today's tasks laid under the energy curve of a day; drag to re-plan. | Database view |
| [Grove](blocks/grove/) | Focused work grows into trees; finished tasks plant a grove with a streak. | Custom page |
| [Daylight](blocks/daylight/) | A calm start page: a landscape, the time, the weather, today's focus and the week's tasks. | Custom page |
| [OKR visualiser](blocks/okr-visualiser/) | Objectives as tanks of key results; drag a key result and save a check-in. | Page block |
| [What moves this objective](blocks/what-moves-this-objective/) | On every objective: which key result to push, and pace through the quarter. | Layout module (experimental) |
| [Waterfall](blocks/waterfall/) | A Gantt plan with dependencies; slip a task and see everything that moves before you apply it. | Page block |
| [If this slips + Gates](blocks/waterfall-slip-and-gates/) | The same plan inside the database: a slip module on each task, and a Gates view of milestones. | Layout module (experimental) + database view |
| [Social scheduler](blocks/social-scheduler/) | Write LinkedIn posts from your ideas, see the "…more" fold, schedule them. Sending is simulated. | Page block |
| [Documents](blocks/documents/) | Invoices and contracts with a live paper preview and PDF export. | Page block |
| [Wick](blocks/arcade/) | A one-button flying game whose high scores are saved to Notion. | Page block |
| [BACKLOG](blocks/backlog/) | Yes, it runs: a 1993-style shooter in an office basement, with best times saved to Notion. | Custom page |
| [Round trips](blocks/round-trips/) | The shortest round trip per driver from a Drivers and a Stops database, labelled exact or approximate. | Page block |

**Experimental:** What moves this objective and the If this slips module are built for a database page layout. In the custom blocks beta a layout instance is never offered the approval to read the page it sits on, so these two also request "Access all pages" (`page.read` on `workspace`): each user approves it once, and the module then works on every row. The Gates view is not affected.

<table>
<tr>
<td width="50%"><a href="blocks/grove/"><img src="docs/screenshots/grove.jpg" alt="Grove: today's tasks over a grove at dusk"></a><br><b>Grove</b></td>
<td width="50%"><a href="blocks/daylight/"><img src="docs/screenshots/daylight.jpg" alt="Daylight: the time, today's focus and the task column over a landscape"></a><br><b>Daylight</b></td>
</tr>
<tr>
<td><a href="blocks/today/"><img src="docs/screenshots/today.png" alt="Today: the day's tasks with one done"></a><br><b>Today</b></td>
<td><a href="blocks/energy/"><img src="docs/screenshots/energy.png" alt="Energy: tasks under the day's energy curve"></a><br><b>Energy</b></td>
</tr>
<tr>
<td><a href="blocks/okr-visualiser/"><img src="docs/screenshots/okr-visualiser.png" alt="OKR visualiser: one objective open with its check-ins"></a><br><b>OKR visualiser</b></td>
<td><a href="blocks/what-moves-this-objective/"><img src="docs/screenshots/what-moves-this-objective.jpg" alt="What moves this objective: the module on an objective's page"></a><br><b>What moves this objective</b></td>
</tr>
<tr>
<td><a href="blocks/waterfall/"><img src="docs/screenshots/waterfall.jpg" alt="Waterfall: a three-day slip moving opening day"></a><br><b>Waterfall</b></td>
<td><a href="blocks/waterfall-slip-and-gates/"><img src="docs/screenshots/waterfall-slip-and-gates.png" alt="If this slips on a task with no room"></a><br><b>If this slips + Gates</b></td>
</tr>
<tr>
<td><a href="blocks/social-scheduler/"><img src="docs/screenshots/social-scheduler.png" alt="Social scheduler: a draft with the …more fold marked"></a><br><b>Social scheduler</b></td>
<td><a href="blocks/documents/"><img src="docs/screenshots/documents.jpg" alt="Documents: an invoice form beside its paper preview"></a><br><b>Documents</b></td>
</tr>
<tr>
<td><a href="blocks/arcade/"><img src="docs/screenshots/arcade.png" alt="Wick in flight between lanterns"></a><br><b>Wick</b></td>
<td><a href="blocks/backlog/"><img src="docs/screenshots/backlog.png" alt="BACKLOG: the first corridor, with a sticky note at the end"></a><br><b>BACKLOG</b></td>
</tr>
<tr>
<td><a href="blocks/round-trips/"><img src="docs/screenshots/round-trips.png" alt="Round trips: three drivers' tours, two exact and one approximate"></a><br><b>Round trips</b></td>
<td></td>
</tr>
</table>

*Screenshots use invented sample data.*

## How to use a block

Each folder is self-contained: the block's source, its Worker, tests, a setup script and two documents.

- **`AGENTS.md`** is written for your AI coding agent (Claude Code, Codex, Cursor…). It lists every database and
  property the block expects, with types and options, how to map the block onto databases you already have, and the
  setup and deploy steps. The quickest route: open the folder in your agent and say *"Set this block up in my Notion
  workspace, following AGENTS.md. Reuse my existing <tasks / OKR / …> database where it fits."*
- **`README.md`** is the short human version.

In short, for any block:

```sh
cd blocks/<block>
npm ci
ntn workers deploy --name <block>                 # deploys the Worker that packages the block
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # creates the databases and binds the block to them
# or reuse your own databases: <NAME>_DATA_SOURCE_ID=<id> npm run setup  (see the block's AGENTS.md)
```

Then add it in Notion (slash command, custom view, page layout or custom page, depending on the block) and approve
the access prompt once. Each block's `src/manifest.ts` (or `schema.ts`) is the single place to rename properties so the
block fits your system.

Some blocks share databases: Today, Energy, Grove and Daylight use one Tasks database; the two OKR blocks share
Objectives, Key results and Check-ins; Waterfall and If this slips + Gates share one plan.

## Requirements

- A Notion plan that can run Workers: **Business or Enterprise**. Custom blocks are in **public beta**, so the SDK,
  the CLI and the UI may still change; these blocks run on `@notionhq/custom-blocks` 0.10.0 and
  `@notionhq/workers` 0.9.13.
- The Notion CLI, `ntn`, logged in to your workspace (`ntn login`).
- Node.js 22.18 or newer (Notion recommends 24).
- Edit access to the page or databases you set the block up on. Each viewer approves the block's data access once.

## Good to know

- These blocks started as demos. They are working examples to learn from and adapt, not maintained products.
- The setup scripts have been written and type-checked carefully but not run against every workspace shape. If one
  stops with a message about a missing or mistyped property, that message tells you what to add or rename.
- The social scheduler does not publish anywhere: sending is simulated. Its `AGENTS.md` describes how you would connect
  your own publisher through a Worker.
- Documents' PDF export runs as a small script on your computer (`npm run exporter`), because a block can't create
  files itself.

## Licence

[MIT](LICENSE). Use, change and share them freely.
