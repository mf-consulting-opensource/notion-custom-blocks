#!/usr/bin/env node
// Adds the invented sample tasks, dated today. Run setup first. Safe to re-run.
import { TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { ids } from "./notion.mjs"
import { seedTasks } from "./seed-tasks.mjs"

if (!ids.tasksDataSource) throw new Error("No Tasks database yet: run npm run setup first.")
seedTasks(ids.tasksDataSource, TASKS_DATA_SOURCE)
