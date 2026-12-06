# Wick (arcade)

A one-button flying game inside Notion. Wick, a small lamplighter bird, flies between chimneys and lights
a string of paper lanterns for every gap it gets through. Your best flight is saved to a row in a Notion
database, and the other rows in that database are the leaderboard you are trying to climb. It shows that a
custom block can be a full canvas game that still reads and writes ordinary Notion data.

![Wick in flight](../../docs/screenshots/arcade.png)

- **Block type:** page block (insert it with `/arcade`)
- **Needs:** one database, **Scores** (Pilot, Lanterns lit, Set on, Role)

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to
reuse a database you already have, and each deploy step.

```sh
npm ci
npm test && npm run check
ntn workers deploy --name arcade
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # or SCORES_DATA_SOURCE_ID=<id> npm run setup
npm run seed                                     # optional: five invented rivals
npm run dev                                      # local preview with sample data
```

Then type `/arcade` on the page, above the Scores table.
