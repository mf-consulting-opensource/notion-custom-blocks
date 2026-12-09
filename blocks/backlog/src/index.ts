import { Worker } from "@notionhq/workers"
import { BLOCK_KEY, RUNS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock(BLOCK_KEY, {
  path: "./blocks/backlog",
  command: "npx vite build",
  output: "dist",
  name: "BACKLOG",
  description: "Yes, it runs: a 1993-style first-person shooter set in an office basement. Best as a custom page.",
  icon: { type: "emoji", emoji: "🗄️" },
  slashCommand: BLOCK_KEY,
  version: 1,
  pages: {},
  dataSources: { runs: RUNS_DATA_SOURCE },
  grants: [
    { action: "page.read", resource: "data_source:runs" },
    { action: "page.insert", resource: "data_source:runs" },
    { action: "user.read", resource: "current_user" },
  ],
})
