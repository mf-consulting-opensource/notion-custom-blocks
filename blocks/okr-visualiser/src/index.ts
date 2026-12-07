import { Worker } from "@notionhq/workers"
import { DATA_SOURCES } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("okr-visualiser", {
  path: "./blocks/okr-visualiser",
  command: "npx vite build",
  output: "dist",
  name: "OKR visualiser",
  description: "Objectives, weighted key results and their check-in history, with the arithmetic in view.",
  icon: { type: "emoji", emoji: "🌊" },
  slashCommand: "okr-visualiser",
  version: 1,
  dataSources: DATA_SOURCES,
  pages: {},
  grants: [
    { action: "page.read", resource: ["data_source:objectives", "data_source:keyResults", "data_source:checkins"] },
    { action: "page.update", resource: ["data_source:keyResults"] },
    { action: "page.insert", resource: ["data_source:checkins"] },
  ],
})
