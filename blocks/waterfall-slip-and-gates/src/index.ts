import { Worker } from "@notionhq/workers"

const worker = new Worker()
export default worker

// The manifest. Property names here are the column names in your databases: rename a column in
// Notion, rename it here, deploy, and run `npm run setup` again. The keys on the left are what the
// code uses and never change. The same two data sources are declared, with the same names, in
// ../waterfall/src/index.ts, so all three blocks can share one pair of databases.
const tasks = {
  name: "Tasks",
  description: "Tasks and milestones, linked by what they depend on",
  properties: {
    title: { name: "Task", type: "title" },
    ref: { name: "Ref", type: "rich_text" },
    phase: { name: "Phase", type: "select" },
    owner: { name: "Owner", type: "select" },
    status: { name: "Status", type: "select" },
    dates: { name: "Dates", type: "date" },
    milestone: { name: "Milestone", type: "checkbox" },
    dependsOn: { name: "Depends on", type: "relation" },
    notes: { name: "Notes", type: "rich_text" },
  },
} as const

const changes = {
  name: "Plan Changes",
  description: "One row per applied slip, with the old and new dates used by Undo",
  properties: {
    title: { name: "Change", type: "title" },
    state: { name: "State", type: "select" },
    moved: { name: "Rows moved", type: "number" },
    before: { name: "Delivery before", type: "date" },
    after: { name: "Delivery after", type: "date" },
    snapshot: { name: "Old and new dates", type: "rich_text" },
    logged: { name: "Logged", type: "created_time" },
  },
} as const

// Layout module for the Tasks page layout: follows the task whose page is open.
worker.customBlock("waterfall-slip", {
  path: "./blocks/slip",
  command: "npx vite build",
  output: "dist",
  name: "If this slips",
  description: "For the open task: what it waits for, what it holds up, and what moves if it runs late.",
  slashCommand: "waterfall-slip",
  version: 1,
  pages: {},
  dataSources: { tasks, changes },
  grants: [
    { action: "page.read", resource: ["containing_page", "data_source:tasks", "data_source:changes"] },
    // Page layouts never offer the containing_page approval. "Access all pages", approved once per user, covers every row.
    { action: "page.read", resource: "workspace" },
    { action: "page.update", resource: ["data_source:tasks", "data_source:changes"] },
    { action: "page.insert", resource: "data_source:changes" },
  ],
})

// Custom database view on Tasks: every milestone as a gate, and the task holding it.
worker.customBlock("waterfall-gates", {
  path: "./blocks/gates",
  command: "npx vite build",
  output: "dist",
  name: "Gates",
  description: "What stands between the plan and its last milestone: each gate, what it still needs and who has it.",
  slashCommand: "waterfall-gates",
  version: 1,
  pages: {},
  dataSources: { tasks },
  grants: [
    { action: "page.read", resource: "data_source:tasks" },
    { action: "page.update", resource: "data_source:tasks" },
  ],
})
