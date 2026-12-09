# For AI agents

This repo holds thirteen independent Notion custom blocks, one per folder under `blocks/`. There is no root package.

1. Pick the block the user wants (the table in `README.md` lists them).
2. Read that folder's `AGENTS.md` end to end before changing anything. It lists the databases and properties the block
   expects, how to map them onto databases the user already has, and the setup and deploy steps.
3. Prefer reusing the user's existing databases: rename properties in the block's manifest/schema file rather than
   creating duplicates, and add only the properties that are missing.
4. Work from inside the block's folder (`npm ci`, `npm test`, `ntn workers deploy`, `npm run setup`).

Shared databases: Today, Energy, Grove and Daylight use the same Tasks database; OKR visualiser and What moves this
objective share Objectives, Key results and Check-ins; Waterfall and If this slips + Gates share Tasks and Plan Changes.
