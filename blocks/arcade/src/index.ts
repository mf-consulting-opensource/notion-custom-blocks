import { Worker } from "@notionhq/workers"
import { BLOCK_KEY, SCORES_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock(BLOCK_KEY, {
  path: "./blocks/wick",
  command: "npx vite build",
  output: "dist",
  name: "Wick",
  description: "Fly a small lamplighter between the chimneys. Your best flight is saved to a Notion row.",
  icon: { type: "emoji", emoji: "🏮" },
  slashCommand: BLOCK_KEY,
  version: 1,
  pages: {},
  dataSources: { scores: SCORES_DATA_SOURCE },
  grants: [
    { action: "page.read", resource: "data_source:scores" },
    { action: "page.insert", resource: "data_source:scores" },
    { action: "page.update", resource: "data_source:scores" },
  ],
})
