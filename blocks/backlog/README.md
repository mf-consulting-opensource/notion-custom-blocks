# BACKLOG

Can it run a shooter? Yes, it runs. BACKLOG is a 1993-style first-person shooter that fills a Notion
page. You go down to sub-basement B7 of an office archive, where the overdue work has come alive:
sticky notes, clock-headed deadlines and filing cabinets that block the way. A stapler, a hole punch, a
keycard door, a secret shelf, and the INBOX ZERO lift as the exit. Every run is saved as a row in a Notion
database, and the fastest finished runs are the best-times board on the title screen. Everything, from
the textures to the font and the sound, is drawn or synthesised in code.

![BACKLOG: the first corridor, with a sticky note waiting at the end](../../docs/screenshots/backlog.png)

- **Block type:** custom page (`/custom`, then **Custom page**, then BACKLOG)
- **Needs:** one database, **Runs** (Player, Time (s), Kills, Kills total, Secrets, Secrets total,
  Finished, Autopilot, Played at, Run key)

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to
reuse a database you already have, and each deploy step.

```sh
npm ci
npm test && npm run check
ntn workers deploy --name backlog
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # or RUNS_DATA_SOURCE_ID=<id> npm run setup
npm run seed                                     # optional: seven invented runs for the board
npm run dev                                      # local preview with sample data
```

Then, on the page with the Runs table, type `/custom`, choose **Custom page** and pick BACKLOG.
