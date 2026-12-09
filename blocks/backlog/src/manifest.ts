// What the block needs from Notion, by property name. This is the one place to rename things.
// The setup script reads this file, checks your database against it and binds the block to it.

/** Worker capability key and slash command. */
export const BLOCK_KEY = "backlog"

export const RUNS_DATA_SOURCE = {
  name: "Runs",
  description: "One row per run of BACKLOG. The fastest finished runs make the best-times board.",
  icon: { type: "emoji", emoji: "🗄️" },
  properties: {
    player: { name: "Player", type: "title" },
    time: { name: "Time (s)", type: "number" },
    kills: { name: "Kills", type: "number" },
    killsTotal: { name: "Kills total", type: "number" },
    secrets: { name: "Secrets", type: "number" },
    secretsTotal: { name: "Secrets total", type: "number" },
    finished: { name: "Finished", type: "checkbox" },
    autopilot: { name: "Autopilot", type: "checkbox" },
    playedAt: { name: "Played at", type: "date" },
    runKey: { name: "Run key", type: "rich_text" },
  },
} as const
