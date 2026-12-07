import { Worker } from "@notionhq/workers"
import { SOURCES } from "./shared/schema.ts"

const worker = new Worker()
export default worker

worker.customBlock("documents", {
  path: "./blocks/documents",
  command: "npx vite build",
  output: "dist",
  name: "Documents",
  description: "Invoices and contracts with a live paper preview and PDF export",
  icon: { type: "emoji", emoji: "📄" },
  slashCommand: "documents",
  version: 1,
  pages: {},
  dataSources: SOURCES,
  grants: [
    { action: "page.read", resource: ["data_source:documents", "data_source:lines", "data_source:clauses"] },
    { action: "page.insert", resource: ["data_source:documents", "data_source:lines", "data_source:clauses"] },
    { action: "page.update", resource: ["data_source:documents", "data_source:lines", "data_source:clauses"] },
    { action: "page.archive", resource: ["data_source:lines"] },
  ],
})
