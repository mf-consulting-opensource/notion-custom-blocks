# Daylight

A calm start page for the day, as a full Notion page. A large landscape, the time, a greeting with your first name, the weather, and the one task that matters most today. Beside it, a column with today's tasks (overdue ones softly marked) and the next six days. Tick a task done, pick today's focus, or open a task's row in a side peek. The landscape changes every day.

![Daylight: the time, today's focus and the task column over a landscape](../../docs/screenshots/daylight.jpg)

- **Block type:** custom page (`/custom`, then **Custom page**, then Daylight)
- **Needs:** the Tasks database (13 properties, shared with Today, Energy and Grove) and a Focus database (5 properties, one row per day, one-way relation to Tasks).
- **Weather** comes from [Open-Meteo](https://open-meteo.com) (no key) for one fixed place. Set it, and the time zone, in [`blocks/daylight/src/config.ts`](blocks/daylight/src/config.ts). The default is Berlin.

## The landscape pictures are not included

The pictures are generated with Google's Gemini image model, using your own API key. They are not in this repo. Without them every scene shows a soft gradient in its colours instead, and the credit line at the bottom says "gradient"; everything else works the same. To make your own:

```bash
GEMINI_API_KEY=<your key> npm run scenes    # needs cwebp (macOS: brew install webp)
ntn workers deploy                          # the pictures are bundled with the block
```

This writes two WebP files per scene into `blocks/daylight/scenes/` (git-ignored). The prompts are in `scripts/scene-prompts.json`; the names and gradient colours in `blocks/daylight/scenes/scenes.json`. Look at each picture before you deploy; generate one again with `npm run scenes -- <scene>`. The screenshot above uses a generated picture.

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to map your own databases, and each step.

## Quick commands

```bash
npm ci
ntn workers deploy --name daylight               # first deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup    # add TASKS_DATA_SOURCE_ID=<id> to reuse your Tasks database
npm run seed                                     # optional sample tasks: six today, four over the next days
npm run dev                                      # local preview with sample data
npm test && npm run check                        # unit tests and types
```
