#!/usr/bin/env node
// Adds the invented sample tasks: six dated today (one already done) and four over the next four days.
// The Focus database stays empty, so the page opens on "What matters most today?". Run setup first. Safe to re-run.
import { TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { ids } from "./notion.mjs"
import { seedTasks } from "./seed-tasks.mjs"
import { seedWeek } from "./seed-week.mjs"

if (!ids.tasksDataSource || !ids.focusDataSource) throw new Error("No databases yet: run npm run setup first.")
seedTasks(ids.tasksDataSource, TASKS_DATA_SOURCE)
seedWeek(ids.tasksDataSource, TASKS_DATA_SOURCE)
