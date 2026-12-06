# Social scheduler

Write LinkedIn posts inside Notion, from the ideas you already collect there. Pick a signal from the inbox, write
the post in a card that looks like the LinkedIn feed, and see exactly where LinkedIn will cut it with "…more" on
desktop and mobile. Then send it to the next free slot, a time you pick, or now, and see the week's queue at a
glance. Posts, signals, video cuts and mentions are all ordinary Notion databases.

Sending is simulated: a built-in stand-in answers every send with a receipt marked "Simulated", so the block works
with Notion alone. To publish for real you connect your own publisher (Buffer, another scheduler or LinkedIn's API)
through a Notion Worker. AGENTS.md describes the contract; that code is not included.

![Social scheduler: a draft in the LinkedIn card, with the "…more" fold marked mid-sentence](../../docs/screenshots/social-scheduler.png)

- **Block type:** page block (slash command `/social-scheduler`).
- **Databases:** Posts, Signals, Cuts (video clips; may stay empty) and Mentions.

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, shows how to map
the block onto databases you already have, and explains where a real publisher would plug in.

```sh
npm ci
ntn workers deploy --name social-scheduler
NOTION_PARENT_PAGE_ID=<page id> npm run setup -- --seed   # new databases with sample rows
# or reuse yours:
POSTS_DATA_SOURCE_ID=<id> SIGNALS_DATA_SOURCE_ID=<id> CUTS_DATA_SOURCE_ID=<id> MENTIONS_DATA_SOURCE_ID=<id> npm run setup
```

Then type `/social-scheduler` on a Notion page. Other commands: `npm test`, `npm run check` (types),
`npm run build:block`, `npm run preview` (the block in your browser on sample rows, no Notion needed).
