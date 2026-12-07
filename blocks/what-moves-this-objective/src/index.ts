import { Worker } from "@notionhq/workers"
import { DATA_SOURCES } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("what-moves-this-objective", {
  path: "./blocks/what-moves-this-objective",
  command: "npx vite build",
  output: "dist",
  name: "What moves this objective",
  description: "For the page layout of Objectives: which key result has the most left to win, and what a new actual would do.",
  icon: { type: "emoji", emoji: "🌊" },
  slashCommand: "what-moves-this-objective",
  version: 1,
  dataSources: DATA_SOURCES,
  pages: {},
  grants: [
    // containing_page: the module reads its own page once, to learn which objective it is on.
    { action: "page.read", resource: ["containing_page", "data_source:objectives", "data_source:keyResults", "data_source:checkins"] },
    // Page layouts never offer the containing_page approval. "Access all pages", approved once per user, covers every row.
    { action: "page.read", resource: "workspace" },
    { action: "page.update", resource: ["data_source:keyResults"] },
    { action: "page.insert", resource: ["data_source:checkins"] },
  ],
})
