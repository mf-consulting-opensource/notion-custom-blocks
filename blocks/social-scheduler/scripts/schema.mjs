// What setup creates for each property the manifest declares (by key), and the option names
// the block writes. Property names come from src/manifest.ts; only settings live here.
import { AUTHOR } from "../blocks/scheduler/src/author.ts"

const opts = (...pairs) => ({ options: pairs.map(([name, color]) => ({ name, color })) })

/** Settings for properties setup creates. Anything not listed is created with its type's defaults. */
export function defaults({ signals, cuts }) {
  return {
    posts: {
      account: { config: opts(["Personal", "blue"]) },
      linkedinStatus: { config: opts(["Draft", "default"], ["Scheduled", "purple"], ["Published", "green"]) },
      writtenBy: { config: opts([AUTHOR.first, "orange"]) },
      sendStatus: { config: opts(["Sending", "blue"], ["Scheduled", "purple"], ["Sent", "green"], ["Error", "red"], ["Unscheduled", "gray"]) },
      scheduleMode: { config: opts(["Next slot", "brown"], ["Exact time", "orange"], ["Now", "green"]) },
      engagementRate: { config: { format: "percent" } },
      // One-way: Signals doesn't need a column back.
      signal: { config: { data_source_id: signals, type: "single_property", single_property: {} } },
      // Two-way: the other side is Cuts' "LinkedIn Posts" (key linkedinPosts).
      socialCut: { config: { data_source_id: cuts, type: "dual_property", dual_property: { synced_property_name: "LinkedIn Posts" } } },
    },
    signals: {
      status: { config: opts(["Unprocessed", "default"], ["In Use", "blue"], ["Used", "green"], ["Archived", "gray"]) },
      capturedBy: { config: opts([AUTHOR.first, "orange"], ["Agent", "gray"]) },
      sourceType: { config: opts(["Manual", "gray"], ["Meeting", "blue"], ["Article", "brown"]) },
    },
    cuts: {
      status: { config: opts(["Ready to Post", "green"], ["Dropped", "gray"]) },
      frame: { config: opts(["4:5", "brown"], ["16:9", "blue"]) },
      lens: { config: opts(["story", "orange"], ["claim", "purple"], ["how-to", "blue"]) },
    },
    mentions: {
      kind: { config: opts(["Person", "blue"], ["Organization", "orange"]) },
    },
  }
}

/** Select options the block writes, by data source and property key. Setup adds any that are missing. */
export const WRITTEN = {
  posts: {
    account: ["Personal"],
    writtenBy: [AUTHOR.first],
    sendStatus: ["Sending", "Scheduled", "Sent", "Error", "Unscheduled"],
    scheduleMode: ["Next slot", "Exact time", "Now"],
  },
  signals: { sourceType: ["Manual"] },
  cuts: {},
  mentions: { kind: ["Person", "Organization"] },
}

/** Status options the block writes. The API can't add status options: setup warns if one is missing. */
export const STATUS = {
  posts: ["Draft", "Scheduled", "Published"],
  signals: ["Unprocessed", "In Use", "Used", "Archived"],
}
