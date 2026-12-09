# Daylight

A calm start page for the day, as a full Notion page. A large landscape, the time, a greeting with your first name, the weather, and the one task that matters most today. Beside it, a column with today's tasks (overdue ones softly marked) and the next six days. Tick a task done, pick today's focus, or open a task's row in a side peek. The landscape changes every day.

![Daylight: the time, today's focus and the task column over a landscape](../../docs/screenshots/daylight.jpg)

- **Block type:** custom page (`/custom`, then **Custom page**, then Daylight)
- **Needs:** the Tasks database (13 properties, shared with Today, Energy and Grove) and a Focus database (5 properties, one row per day, one-way relation to Tasks).
- **Weather** comes from [Open-Meteo](https://open-meteo.com) (no key) for one fixed place. Set it, and the time zone, in [`blocks/daylight/src/config.ts`](blocks/daylight/src/config.ts). The default is Berlin.

## The landscape pictures

Eight landscape pictures generated with Google's Gemini image model are included in `blocks/daylight/scenes/` and bundled with the block; a different one shows each day. The prompts used to make them are in [`blocks/daylight/scenes/PROMPTS.md`](blocks/daylight/scenes/PROMPTS.md).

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
