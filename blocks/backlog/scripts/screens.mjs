// Title, gameplay+HUD, stats and death screens rendered in Node:  node scripts/screens.mjs <outdir> [W]
import { makeArt } from "../blocks/backlog/src/game/art.ts"
import { createRenderer } from "../blocks/backlog/src/game/render.ts"
import { drawDeath, drawEffects, drawHud, drawStats, drawTitle, HUD_H } from "../blocks/backlog/src/game/screens.ts"
import { createWorld } from "../blocks/backlog/src/game/world.ts"
import { writePng } from "./png.mjs"
const [out, W = 356] = process.argv.slice(2)
const w = Number(W), H = 200
const art = makeArt(), world = createWorld(), r = createRenderer(art, world.level, world.grid)
const board = { status: "ready", total: 7, rows: [{ rank: 1, name: "Ada Quill", time: 128.4 }, { rank: 2, name: "Bram Tansy", time: 141.0 }, { rank: 3, name: "Player", time: 150.2, you: true }, { rank: 4, name: "Corin Vale", time: 176.9 }, { rank: 5, name: "Dot Merriweather", time: 203.3 }, { rank: 6, name: "Eli Fenn", time: 251.7 }] }
const frame = () => ({ w, h: H, px: new Uint32Array(w * H) })
const run = { time: 150.27, kills: 12, killsTotal: 13, secrets: 1, secretsTotal: 1, autopilot: false }
world.doors[0].open = 1
let f = frame(); r.draw(f, world, { x: 5.5, y: 18.2, angle: -Math.PI / 2, bob: 0 }, 1.5, H, { reducedMotion: false, weapon: false })
drawTitle(f, { time: 0, board, sound: false, reducedMotion: false, player: "Ada Quill" }); writePng(`${out}/title-${w}.png`, f, 3)
f = frame(); world.message = { text: "COFFEE. +10", t: 1 }; world.time = 42.3; world.kills = 3
r.draw(f, world, { x: 5.5, y: 17.6, angle: -Math.PI / 2, bob: 0 }, 1.5, H - HUD_H, { reducedMotion: false }); drawEffects(f, world, H - HUD_H, false); drawHud(f, world, art, 0, false); writePng(`${out}/play-${w}.png`, f, 3)
f = frame(); r.draw(f, world, { x: 30.5, y: 23.2, angle: -Math.PI / 2 - 0.25, bob: 0 }, 1.5, H, { reducedMotion: false, weapon: false })
drawStats(f, { time: 0, since: 3, run, board, save: { status: "saved", place: { rank: 3, of: 7 } }, reducedMotion: false }); writePng(`${out}/stats-${w}.png`, f, 3)
f = frame(); r.draw(f, world, { x: 12.5, y: 19.5, angle: -1, bob: 0 }, 1.5, H, { reducedMotion: false })
drawDeath(f, { time: 0, since: 3, run, save: { status: "failed", reason: "Notion didn't confirm the save." }, reducedMotion: false }); writePng(`${out}/death-${w}.png`, f, 3)
