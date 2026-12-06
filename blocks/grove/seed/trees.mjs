// The seeded trees as plain values, dated relative to `today`. Used by scripts/seed.mjs and by the local sample data.
import { addDays } from "../blocks/grove/src/dates.ts"
import { seedFrom, speciesFor } from "../blocks/grove/src/grove.ts"
import { HISTORY } from "./history.mjs"

export const seedTrees = (today) =>
  HISTORY.map((h) => ({
    id: `${h.name}:${h.ago}`,
    name: h.name,
    day: addDays(today, -h.ago),
    time: h.time,
    minutes: h.minutes,
    species: speciesFor(h.area),
    growth: h.minutes >= 25 ? 1 : 0.7,
    waterings: h.waterings,
    wateredOn: h.waterings ? addDays(today, -Math.max(1, h.ago - 1)) : null,
    seed: seedFrom(h.name),
    key: `seed-${seedFrom(h.name)}`,
  }))
