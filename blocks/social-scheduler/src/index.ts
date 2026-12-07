// The Worker: one custom block, nothing else. No webhooks, no syncs, no secrets and no
// network grant, so nothing here talks to LinkedIn or any other service. Publishing is
// simulated inside the block (blocks/scheduler/src/SimulatedPublisher.tsx).
import { Worker } from "@notionhq/workers"
import { DATA_SOURCES } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("social-scheduler", {
  path: "./blocks/scheduler",
  command: "npx vite build",
  output: "dist",
  name: "Social scheduler",
  description: "Write LinkedIn posts from your signals, schedule them into slots and see the week. Sending is simulated.",
  icon: { type: "emoji", emoji: "✍️" },
  slashCommand: "social-scheduler",
  version: 1,
  pages: {},
  dataSources: DATA_SOURCES,
  grants: [
    { action: "page.read", resource: ["data_source:posts", "data_source:signals", "data_source:cuts", "data_source:mentions"] },
    { action: "page.insert", resource: ["data_source:posts", "data_source:signals", "data_source:mentions"] },
    { action: "page.update", resource: ["data_source:posts", "data_source:signals", "data_source:cuts"] },
    { action: "page.archive", resource: ["data_source:posts"] },
  ],
})
