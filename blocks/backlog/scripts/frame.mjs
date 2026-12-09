// Renders 3D views in Node (no browser):  node scripts/frame.mjs <outdir> [W]
import { makeArt } from "../blocks/backlog/src/game/art.ts"
import { createRenderer } from "../blocks/backlog/src/game/render.ts"
import { createWorld } from "../blocks/backlog/src/game/world.ts"
import { writePng } from "./png.mjs"
const [out, W = 356] = process.argv.slice(2)
const H = 200, viewH = 172
const art = makeArt()
const world = createWorld()
const r = createRenderer(art, world.level, world.grid)
const shots = {
  start: { x: 5.5, y: 23.5, angle: -Math.PI / 2, open: [] },
  corridor: { x: 5.5, y: 18.6, angle: -Math.PI / 2, open: [[5, 19]] },
  cubicles: { x: 8.5, y: 10.5, angle: -0.5, open: [] },
  servers: { x: 20.5, y: 5.6, angle: 0.02, open: [] },
  records: { x: 27.5, y: 8.5, angle: 1.3, open: [[27, 7]] },
  facilities: { x: 20.3, y: 18.5, angle: Math.PI, open: [[21, 18]] },
  lift: { x: 30.5, y: 21.2, angle: Math.PI / 2, open: [[30, 21]] },
}
const t0 = performance.now(); let n = 0
for (const [name, s] of Object.entries(shots)) {
  for (const d of world.doors) d.open = s.open.some(([x, y]) => d.x === x && d.y === y) ? 1 : 0
  const frame = { w: Number(W), h: H, px: new Uint32Array(Number(W) * H) }
  r.draw(frame, world, { x: s.x, y: s.y, angle: s.angle, bob: 0 }, 2, viewH, { reducedMotion: false })
  n++
  writePng(`${out}/view-${name}.png`, frame, 3)
}
const t = performance.now(); for (let i = 0; i < 60; i++) r.draw({ w: Number(W), h: H, px: new Uint32Array(Number(W) * H) }, world, { x: 5.5, y: 18.6, angle: -1.57, bob: 0 }, i / 60, viewH, { reducedMotion: false })
console.log("ms per frame (node):", ((performance.now() - t) / 60).toFixed(2))
