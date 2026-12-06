# Grove

A full-screen Notion page where focused work grows into trees. Pick one of today's tasks, plant a seed, and a sapling grows while you work. Mark the task done and the tree is planted for good, as a row in a Grove database linked to the task. Days with a finished tree build a streak; scroll up to walk back through earlier days. The light follows the real time of day.

![Grove: today's tasks over a grove at dusk](../../docs/screenshots/grove.jpg)

- **Block type:** custom page (`/custom`, then **Custom page**, then Grove)
- **Needs:** the Tasks database (13 properties, shared with Today and Energy) and a Grove database (11 properties, one row per tree, one-way relation to Tasks).

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to map your own databases, and each step.

## Quick commands

```bash
npm ci
ntn workers deploy --name grove                  # first deploy
NOTION_PARENT_PAGE_ID=<page id> npm run setup    # add TASKS_DATA_SOURCE_ID=<id> to reuse your Tasks database
npm run seed                                     # optional sample tasks and five weeks of trees
npm run dev                                      # local preview with sample data
npm test && npm run check                        # unit tests and types
```
