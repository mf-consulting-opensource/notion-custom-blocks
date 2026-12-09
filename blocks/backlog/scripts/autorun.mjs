// Plays the level with the autopilot in Node and prints the outcome:  node scripts/autorun.mjs [seed]
import { createWorld, step } from "../blocks/backlog/src/game/world.ts"
import { createAutopilot } from "../blocks/backlog/src/game/autopilot.ts"
const seed = Number(process.argv[2] ?? 7)
const w = createWorld(undefined, seed)
const ap = createAutopilot()
for (let i = 0; i < 120 * 600 && !w.finished && !w.player.dead; i++) step(w, ap.input(w), 1 / 120)
const p = w.player
console.log({ seed, finished: w.finished, dead: p.dead, time: w.time.toFixed(1), hp: p.hp, staples: p.staples, kills: `${w.kills}/${w.killsTotal}`, secrets: `${w.secrets}/${w.secretsTotal}` })
