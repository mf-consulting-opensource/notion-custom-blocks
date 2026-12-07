import { Worker } from "@notionhq/workers"

const worker = new Worker()
export default worker

// The manifest. Property names here are the column names in your databases: rename a column in
// Notion, rename it here, deploy, and run `npm run setup` again. The keys on the left are what the
// code uses and never change. The same two data sources are declared, with the same names, in
// ../waterfall-slip-and-gates/src/index.ts, so all three blocks can share one pair of databases.
worker.customBlock("waterfall", {
  path: "./blocks/waterfall",
  command: "npx vite build",
  output: "dist",
  name: "Waterfall",
  description: "A project plan that shows what one late task does to everything after it.",
  slashCommand: "waterfall",
  version: 1,
  pages: {},
  dataSources: {
    tasks: {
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
    },
    changes: {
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
    },
  },
  grants: [
    { action: "page.read", resource: ["data_source:tasks", "data_source:changes"] },
    { action: "page.update", resource: ["data_source:tasks", "data_source:changes"] },
    { action: "page.insert", resource: "data_source:changes" },
  ],
})
