import { Worker } from "@notionhq/workers"
import { BLOCK_KEY, DRIVERS_DATA_SOURCE, STOPS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock(BLOCK_KEY, {
  path: "./blocks/round-trips",
  command: "npx vite build",
  output: "dist",
  name: "Round trips",
  description: "The shortest round trip for each driver, from a Drivers and a Stops database. Straight-line distances.",
  icon: { type: "emoji", emoji: "🧭" },
  slashCommand: BLOCK_KEY,
  version: 1,
  pages: {},
  dataSources: { drivers: DRIVERS_DATA_SOURCE, stops: STOPS_DATA_SOURCE },
  grants: [
    { action: "page.read", resource: "data_source:drivers" },
    { action: "page.read", resource: "data_source:stops" },
  ],
})
