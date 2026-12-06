// What the block needs from Notion, by property name. This is the one place to rename things.
// The setup script reads this file, checks your database against it and binds the block to it.

/** Worker capability key and slash command. */
export const BLOCK_KEY = "arcade"

export const SCORES_DATA_SOURCE = {
  name: "Scores",
  description: "One row per pilot, with the most lanterns lit in a single flight",
  icon: { type: "emoji", emoji: "🏮" },
  properties: {
    pilot: { name: "Pilot", type: "title" },
    lit: { name: "Lanterns lit", type: "number" },
    setOn: { name: "Set on", type: "date" },
    role: { name: "Role", type: "select" },
  },
} as const

