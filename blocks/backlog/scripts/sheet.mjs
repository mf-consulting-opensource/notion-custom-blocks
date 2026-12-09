// Contact sheet of every texture and sprite:  node scripts/sheet.mjs <out.png>
import { makeArt } from "../blocks/backlog/src/game/art.ts"
import { writePng } from "./png.mjs"
const art = makeArt()
const tiles = [...art.walls.values(), ...art.wallsAlt.values(), ...art.floors, art.ceiling, art.lightPanel, ...Object.values(art.sprites), ...Object.values(art.weapons)]
const cols = 8, cell = 130
const rows = Math.ceil(tiles.length / cols)
const out = { w: cols * cell, h: rows * cell, px: new Uint32Array(cols * cell * rows * cell).fill(0xff3a3530) }
tiles.forEach((t, i) => {
  const ox = (i % cols) * cell + 1, oy = Math.floor(i / cols) * cell + 1
  const z = t.w > 64 ? 1 : 2
  for (let y = 0; y < t.h * z; y++) for (let x = 0; x < t.w * z; x++) { const c = t.px[Math.floor(y / z) * t.w + Math.floor(x / z)]; if (c >>> 24 && x < cell - 2 && y < cell - 2) out.px[(oy + y) * out.w + ox + x] = (c | 0xff000000) >>> 0 }
})
writePng(process.argv[2], out)
console.log(tiles.length, "tiles")
