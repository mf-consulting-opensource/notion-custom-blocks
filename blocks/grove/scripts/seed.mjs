#!/usr/bin/env node
// Adds the invented sample tasks (dated today) and the tree history. Run setup first. Safe to re-run.
import { GROVE_DATA_SOURCE, TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { ids } from "./notion.mjs"
import { seedTasks } from "./seed-tasks.mjs"
import { seedTrees } from "./seed-trees.mjs"

if (!ids.tasksDataSource || !ids.groveDataSource) throw new Error("No databases yet: run npm run setup first.")
seedTasks(ids.tasksDataSource, TASKS_DATA_SOURCE)
seedTrees(ids.groveDataSource, GROVE_DATA_SOURCE)
