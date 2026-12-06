// Procedural trees. Branches grow toward points scattered in a crown (space colonisation),
// so every tree is different, looks grown rather than drawn, and carries a natural birth
// order: each ring and leaf knows at which point of the session it appears.
import type { Species } from "../grove.ts"
import { add, clamp, cross, len, lerp, lerp3, mul, norm, rng, sub, type Rng, type V3 } from "./math.ts"

export type TreeMesh = {
  height: number
  /** Crown centre and radius, for petals, picking and labels. */
  crown: { y: number; r: number }
  bark: Float32Array // BARK_STRIDE floats per vertex
  index: Uint16Array
  leaves: Float32Array // LEAF_STRIDE floats per card, in random order so a prefix is a thinner tree
  leafCount: number
  grownLeaves: number
}
/** centre 3, previous centre 3, outward 3, radius, birth, previous birth, along */
export const BARK_STRIDE = 13
/** position 3, birth, normal 3, size, tone, turn, shade, death, hang */
export const LEAF_STRIDE = 13

type Lobe = { c: V3; r: V3 }
type Shape = {
  height: [number, number]
  trunk: number // share of the height before the crown opens
  lean: number
  lobes: (h: number, r: Rng) => Lobe[]
  attractors: number
  step: number
  rise: number // upward pull while growing
  thick: number
  perTip: number
  card: number
  spread: number
  hang?: number
}

const ring = (n: number, r: Rng, f: (a: number, i: number) => Lobe): Lobe[] => {
  const turn = r() * 6.28
  return Array.from({ length: n }, (_, i) => f(turn + (i / n) * 6.283 + r.range(-0.25, 0.25), i))
}

const SHAPES: Record<Exclude<Species, "Fennspire">, Shape> = {
  // Low fork, wide clouds of blossom.
  Morrowbloom: {
    height: [4.7, 5.3], trunk: 0.25, lean: 0.5, attractors: 250, step: 0.2, rise: 0.12, thick: 0.034, perTip: 9, card: 0.5, spread: 0.34,
    lobes: (h, r) => [
      { c: [r.range(-0.2, 0.2), h * 0.78, r.range(-0.2, 0.2)], r: [h * 0.27, h * 0.17, h * 0.27] },
      ...ring(5, r, (a) => {
        const d = h * r.range(0.27, 0.38), s = h * r.range(0.15, 0.2)
        return { c: [Math.cos(a) * d, h * r.range(0.52, 0.7), Math.sin(a) * d], r: [s * 1.15, s * 0.72, s * 1.15] }
      }),
    ],
  },
  // Upright egg of ember-coloured leaves.
  Emberel: {
    height: [5.8, 6.8], trunk: 0.24, lean: 0.2, attractors: 280, step: 0.23, rise: 0.22, thick: 0.034, perTip: 8, card: 0.54, spread: 0.36,
    lobes: (h, r) => [
      { c: [0, h * 0.84, 0], r: [h * 0.14, h * 0.14, h * 0.14] },
      { c: [0, h * 0.64, 0], r: [h * 0.22, h * 0.2, h * 0.22] },
      ...ring(5, r, (a, i) => {
        const d = h * r.range(0.15, 0.23), s = h * r.range(0.12, 0.17)
        return { c: [Math.cos(a) * d, h * (0.42 + (i % 3) * 0.1), Math.sin(a) * d], r: [s, s * 0.85, s] }
      }),
    ],
  },
  // Slim, pale bark, airy.
  Silverlin: {
    height: [6.6, 7.8], trunk: 0.3, lean: 0.35, attractors: 210, step: 0.24, rise: 0.3, thick: 0.023, perTip: 7, card: 0.42, spread: 0.36,
    lobes: (h, r) => [
      { c: [r.range(-0.2, 0.2), h * 0.86, 0], r: [h * 0.09, h * 0.13, h * 0.09] },
      { c: [r.range(-0.3, 0.3), h * 0.68, r.range(-0.2, 0.2)], r: [h * 0.13, h * 0.13, h * 0.13] },
      ...ring(4, r, (a, i) => {
        const d = h * r.range(0.08, 0.14), s = h * r.range(0.08, 0.12)
        return { c: [Math.cos(a) * d, h * (0.42 + i * 0.085), Math.sin(a) * d], r: [s, s * 0.95, s] }
      }),
    ],
  },
  // Broad, heavy, sheltering.
  Hollin: {
    height: [5.4, 6.2], trunk: 0.24, lean: 0.3, attractors: 330, step: 0.23, rise: 0.1, thick: 0.045, perTip: 8, card: 0.58, spread: 0.36,
    lobes: (h, r) => [
      { c: [0, h * 0.78, 0], r: [h * 0.27, h * 0.18, h * 0.27] },
      ...ring(6, r, (a, i) => {
        const d = h * r.range(0.28, 0.38), s = h * r.range(0.16, 0.21)
        return { c: [Math.cos(a) * d, h * (0.5 + (i % 2) * 0.13), Math.sin(a) * d], r: [s, s * 0.76, s] }
      }),
    ],
  },
  // A dome with long hanging strands.
  Veilwood: {
    height: [5.2, 6], trunk: 0.34, lean: 0.4, attractors: 190, step: 0.24, rise: 0.16, thick: 0.04, perTip: 4, card: 0.42, spread: 0.22, hang: 0.5,
    lobes: (h, r) => [
      { c: [0, h * 0.8, 0], r: [h * 0.24, h * 0.15, h * 0.24] },
      ...ring(5, r, (a) => {
        const d = h * r.range(0.26, 0.34), s = h * 0.14
        return { c: [Math.cos(a) * d, h * r.range(0.66, 0.76), Math.sin(a) * d], r: [s, s * 0.8, s] }
      }),
    ],
  },
}

type Node = { p: V3; parent: number; kids: number[]; path: number; r: number; birth: number }
type Leaf = { p: V3; birth: number; n: V3; size: number; tone: number; turn: number; shade: number; death: number; hang: number }

export function buildTree(species: Species, seed: number): TreeMesh {
  const r = rng(seed)
  const nodes: Node[] = [{ p: [0, -0.12, 0], parent: -1, kids: [], path: 0, r: 0, birth: 0 }]
  const push = (p: V3, parent: number) => {
    nodes.push({ p, parent, kids: [], path: nodes[parent].path + len(sub(p, nodes[parent].p)), r: 0, birth: 0 })
    nodes[parent].kids.push(nodes.length - 1)
    return nodes.length - 1
  }
  const leaves: Leaf[] = []
  let height: number
  let thick: number
  let lobes: Lobe[] = []

  if (species === "Fennspire") {
    height = r.range(6.2, 7.8)
    thick = 0.026
    const top = spire(r, height, nodes, push)
    void top
  } else {
    const s = SHAPES[species]
    height = r.range(...s.height)
    thick = s.thick
    lobes = s.lobes(height, r)
    colonise(s, r, height, lobes, nodes, push)
  }

  // Thickness follows what a branch carries; births follow the distance from the root.
  const maxPath = Math.max(...nodes.map((n) => n.path))
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    n.r = n.kids.length ? Math.pow(n.kids.reduce((sum, k) => sum + Math.pow(nodes[k].r, 2.25), 0), 1 / 2.25) : 0.011
    n.birth = 0.03 + 0.8 * Math.pow(n.path / maxPath, 0.9)
  }
  const scale = (thick * height) / nodes[0].r
  for (const n of nodes) {
    const flare = 1 + 0.75 * Math.exp(-Math.max(0, n.p[1]) * 3.2)
    n.r = Math.max(0.009, n.r * lerp(1, scale, clamp(n.r / nodes[0].r + 0.25))) * (n.path < height * 0.3 ? flare : 1)
  }

  if (species === "Fennspire") spireLeaves(r, height, nodes, leaves)
  else {
    crownLeaves(SHAPES[species], r, height, lobes, nodes, leaves)
    youngLeaves(SHAPES[species], r, height, nodes, leaves)
  }
  seedlingLeaves(r, nodes, leaves)

  // Shuffled, so drawing the first k cards is a lighter version of the same tree.
  for (let i = leaves.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[leaves[i], leaves[j]] = [leaves[j], leaves[i]]
  }
  // Leaves that only belong to a young tree go last, so a grown one never pays for them.
  leaves.sort((a, b) => Number(a.death < 1) - Number(b.death < 1))
  const data = new Float32Array(leaves.length * LEAF_STRIDE)
  leaves.forEach((l, i) => data.set([...l.p, l.birth, ...l.n, l.size, l.tone, l.turn, l.shade, l.death, l.hang], i * LEAF_STRIDE))

  const ys = leaves.filter((l) => l.death > 1).map((l) => l.p[1])
  const top = Math.max(...ys), low = Math.min(...ys)
  const reach = Math.max(...leaves.map((l) => Math.hypot(l.p[0], l.p[2])))
  return { height: top + 0.2, crown: { y: (top + Math.max(low, height * 0.35)) / 2, r: reach }, ...barkMesh(nodes, r), leaves: data, leafCount: leaves.length, grownLeaves: leaves.filter((l) => l.death > 1).length }
}

function colonise(s: Shape, r: Rng, h: number, lobes: Lobe[], nodes: Node[], push: (p: V3, parent: number) => number) {
  const a = r() * 6.283
  const lean: V3 = [Math.cos(a) * s.lean, 0, Math.sin(a) * s.lean * 0.6]
  let tip = 0
  const trunk = h * s.trunk
  const bend = r.range(-1, 1) * 0.12
  for (let y = s.step * 0.6; y < trunk; y += s.step) {
    const t = y / trunk
    tip = push([lean[0] * t * t * 0.55 + Math.sin(t * 3.1) * bend, y, lean[2] * t * t * 0.55 + Math.cos(t * 2.6) * bend * 0.6 - bend * 0.6], tip)
  }
  const volume = lobes.map((l) => l.r[0] * l.r[1] * l.r[2])
  const total = volume.reduce((x, y) => x + y, 0)
  const points: V3[] = []
  lobes.forEach((l, i) => {
    const n = Math.max(12, Math.round((s.attractors * volume[i]) / total))
    for (let k = 0; k < n; k++) {
      // Toward the shell: that is where the light is.
      const d = norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1])
      const m = Math.pow(r(), 0.42)
      points.push([l.c[0] + d[0] * l.r[0] * m + lean[0], l.c[1] + d[1] * l.r[1] * m, l.c[2] + d[2] * l.r[2] * m + lean[2]])
    }
  })
  let alive = points.map((p) => ({ p, near: 0, d: Infinity }))
  let fresh = 0
  const kill = s.step * 1.25
  for (let iter = 0; iter < 110 && alive.length; iter++) {
    for (const at of alive)
      for (let i = fresh; i < nodes.length; i++) {
        const d = len(sub(at.p, nodes[i].p))
        if (d < at.d) (at.d = d), (at.near = i)
      }
    fresh = nodes.length
    alive = alive.filter((at) => at.d > kill)
    const pull = new Map<number, V3>()
    for (const at of alive) pull.set(at.near, add(pull.get(at.near) ?? [0, 0, 0], norm(sub(at.p, nodes[at.near].p))))
    for (const [i, dir] of pull) {
      if (nodes[i].kids.length > 3) continue
      const parent = nodes[i].parent >= 0 ? norm(sub(nodes[i].p, nodes[nodes[i].parent].p)) : ([0, 1, 0] as V3)
      const d = norm(add(add(norm(dir), mul(parent, 0.55)), [r.range(-0.16, 0.16), s.rise + r.range(-0.1, 0.1), r.range(-0.16, 0.16)]))
      push(add(nodes[i].p, mul(d, s.step)), i)
    }
    if (nodes.length > 1500) break
  }
  // One relaxing pass takes the stair-steps out of the branches.
  const soft = nodes.map((n) => (n.parent >= 0 && n.kids.length ? lerp3(n.p, mul(add(nodes[n.parent].p, nodes[n.kids[0]].p), 0.5), 0.5) : n.p))
  nodes.forEach((n, i) => (n.p = soft[i]))
}

function crownLeaves(s: Shape, r: Rng, h: number, lobes: Lobe[], nodes: Node[], out: Leaf[]) {
  const centre: V3 = [0, h * 0.58, 0]
  const radius = Math.max(...lobes.map((l) => Math.hypot(l.c[0], l.c[2]) + l.r[0]))
  const bottom = Math.min(...lobes.map((l) => l.c[1] - l.r[1])), top = Math.max(...lobes.map((l) => l.c[1] + l.r[1]))
  for (const n of nodes) {
    const tip = n.kids.length === 0
    if (!tip && !(n.r < 0.03 && n.path > h * 0.35 && r() < 0.5)) continue
    let lobe = lobes[0], best = Infinity
    for (const l of lobes) {
      const d = len(sub(n.p, l.c)) / l.r[0]
      if (d < best) (best = d), (lobe = l)
    }
    const count = tip ? s.perTip : Math.ceil(s.perTip / 3)
    for (let k = 0; k < count; k++) {
      const off = mul(norm([r() * 2 - 1, (r() * 2 - 1) * 0.8, r() * 2 - 1]), s.spread * Math.pow(r(), 0.5))
      const p = add(n.p, off)
      const inLobe = norm([(p[0] - lobe.c[0]) / lobe.r[0], (p[1] - lobe.c[1]) / lobe.r[1] + 0.12, (p[2] - lobe.c[2]) / lobe.r[2]])
      const normal = norm(add(mul(inLobe, 0.72), mul(norm(sub(p, centre)), 0.42)))
      const depth = clamp(len([(p[0] - lobe.c[0]) / lobe.r[0], (p[1] - lobe.c[1]) / lobe.r[1], (p[2] - lobe.c[2]) / lobe.r[2]]))
      const up = clamp((p[1] - bottom) / (top - bottom))
      out.push({
        p, birth: Math.min(0.95, n.birth + 0.03 + r() * 0.1), n: normal, size: s.card * r.range(0.72, 1.2), tone: r(), turn: r() * 6.283,
        shade: (0.45 + 0.55 * depth * depth) * (0.62 + 0.38 * up), death: 2, hang: 0,
      })
    }
    for (let strand = 0; s.hang && tip && n.p[1] > h * 0.5 && strand < 2; strand++) {
      // Strands: cards strung below the tip, swinging more the lower they are.
      const outward = norm([n.p[0], 0, n.p[2]])
      const length = Math.min(n.p[1] - 0.45, h * s.hang * r.range(0.25, 1.2))
      const ox = r.range(-0.3, 0.3), oz = r.range(-0.3, 0.3), bow = r.range(0.15, 0.5)
      for (let d = 0.1; d < length; d += 0.2) {
        const t = d / length
        out.push({
          p: [n.p[0] + ox + outward[0] * bow * Math.sqrt(t), n.p[1] - d, n.p[2] + oz + outward[2] * bow * Math.sqrt(t)],
          birth: Math.min(0.97, n.birth + 0.04 + t * 0.14), n: norm([outward[0], 0.35 - t * 0.3, outward[2]]), size: s.card * lerp(0.85, 0.5, t) * r.range(0.85, 1.1),
          tone: r(), turn: r.range(-0.22, 0.22), shade: (0.6 + 0.4 * clamp(Math.hypot(n.p[0], n.p[2]) / radius)) * lerp(1, 0.82, t), death: 2, hang: d,
        })
      }
    }
  }
}

/** While a branch is still growing, wherever it ends is a leafy tip. Those leaves thin out once it has moved on. */
function youngLeaves(s: Shape, r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  for (const n of nodes) {
    if (!n.kids.length || n.path < h * 0.1 || r() < 0.15) continue
    for (let k = 0; k < 4; k++) {
      const d = norm([r() * 2 - 1, r() * 1.4 - 0.4, r() * 2 - 1])
      out.push({
        p: add(n.p, mul(d, s.spread * 1.45 * Math.sqrt(r()))), birth: Math.max(0.12 + r() * 0.03, n.birth - 0.075 + r() * 0.04), n: norm(add(d, [n.p[0] * 0.5, 0.5, n.p[2] * 0.5])), size: s.card * r.range(1.1, 1.65),
        tone: r(), turn: r() * 6.283, shade: 0.75 + 0.25 * r(), death: Math.min(0.99, n.birth + r.range(0.17, 0.3)), hang: 0,
      })
    }
  }
}

/** A conifer is easier said directly: a straight stem and whorls that shorten toward the top. */
function spire(r: Rng, h: number, nodes: Node[], push: (p: V3, parent: number) => number) {
  let tip = 0
  const step = 0.24
  const stem: number[] = []
  for (let y = step * 0.5; y < h; y += step) stem.push((tip = push([Math.sin(y * 0.6) * 0.03, y, Math.cos(y * 0.5) * 0.03], tip)))
  let turn = r() * 6.283
  for (const s of stem) {
    const y = nodes[s].p[1] / h
    if (y < 0.1 || y > 0.97) continue
    const long = h * 0.27 * Math.pow(1 - y, 0.82) * (1 - 0.55 * Math.exp(-(y - 0.08) * 12)) + 0.1
    const n = y > 0.85 ? 3 : 5
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.283 + r.range(-0.2, 0.2)
      const l = long * r.range(0.78, 1.12)
      let at = s
      const steps = Math.max(1, Math.round(l / 0.34))
      for (let k = 1; k <= steps; k++) {
        const t = k / steps
        at = push([nodes[s].p[0] + Math.cos(a) * l * t, nodes[s].p[1] + l * (0.16 * t - 0.5 * t * t) + 0.02, nodes[s].p[2] + Math.sin(a) * l * t], at)
      }
    }
    turn += 2.4
  }
  return tip
}

function spireLeaves(r: Rng, h: number, nodes: Node[], out: Leaf[]) {
  for (const n of nodes) {
    const reach = Math.hypot(n.p[0], n.p[2])
    const y = n.p[1] / h
    const limit = h * 0.27 * Math.pow(Math.max(0, 1 - y), 0.82) + 0.1
    if (reach < 0.08 && y < 0.93) {
      // Wherever the stem ends while it grows, it ends in a green tip.
      for (let k = 0; k < 5; k++) {
        const b = k * 1.256 + r()
        out.push({
          p: add(n.p, [Math.cos(b) * 0.1, r.range(-0.12, 0.06), Math.sin(b) * 0.1]), birth: Math.max(0.02, n.birth - 0.07), n: norm([Math.cos(b), 0.6, Math.sin(b)]), size: 0.5, tone: r(), turn: r.range(-0.5, 0.5),
          shade: 0.9, death: Math.min(0.99, n.birth + 0.12 + r() * 0.06), hang: 0,
        })
      }
      continue
    }
    const a = Math.atan2(n.p[2], n.p[0])
    const depth = clamp(reach / limit)
    for (let k = 0; k < 2; k++) {
      const p = add(n.p, [r.range(-0.1, 0.1), r.range(-0.08, 0.06), r.range(-0.1, 0.1)])
      out.push({
        p, birth: Math.min(0.95, n.birth + 0.03 + r() * 0.06), n: norm([Math.cos(a) * 0.8, 0.5 + r() * 0.25, Math.sin(a) * 0.8]),
        size: r.range(0.42, 0.6) * lerp(0.7, 1.05, 1 - y), tone: r(), turn: r.range(-0.5, 0.5), shade: (0.35 + 0.65 * depth) * (0.7 + 0.3 * y), death: 2, hang: 0,
      })
    }
  }
}

/** The first pairs of leaves up the stem. They drop once the real crown is there. */
function seedlingLeaves(r: Rng, nodes: Node[], out: Leaf[]) {
  let i = 0
  for (let pair = 0; pair < 9; pair++) {
    i = nodes[i].kids[0] ?? -1
    if (i < 0) break
    const n = nodes[i]
    const before = nodes[n.parent]
    const a = pair * 1.9 + r()
    for (const side of [0, Math.PI]) {
      const d: V3 = [Math.cos(a + side), 0.35, Math.sin(a + side)]
      out.push({
        p: add(lerp3(before.p, n.p, 0.6), mul(d, 0.16)), birth: Math.max(0, lerp(before.birth, n.birth, 0.5) - 0.04), n: norm([d[0] * 0.5, 1, d[2] * 0.5]),
        size: 0.34, tone: -1, turn: side ? 2.2 : -0.9, shade: 1, death: 0.3 + pair * 0.035, hang: 0,
      })
    }
  }
}

function barkMesh(nodes: Node[], r: Rng): { bark: Float32Array; index: Uint16Array } {
  const verts: number[] = []
  const index: number[] = []
  const ringAt = (c: Node, prev: Node, dir: V3, sides: number, phase: number) => {
    const u = norm(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(dir, u)
    const start = verts.length / BARK_STRIDE
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * 6.28318 + phase
      const n = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)))
      verts.push(...c.p, ...prev.p, ...n, c.r, c.birth, prev.birth, c.path)
    }
    return start
  }
  // Each chain follows its thickest child, so limbs run through forks without a seam.
  const starts: [number, number][] = [[0, nodes[0].kids[0]]]
  while (starts.length) {
    const [from, first] = starts.pop()!
    if (first === undefined) continue
    const sides = nodes[first].r > 0.07 ? 9 : nodes[first].r > 0.03 ? 5 : 3
    if ((verts.length / BARK_STRIDE) > 64000) break
    const phase = r() * 6.28
    const base = { ...nodes[from], r: Math.min(nodes[from].r, nodes[first].r * 1.15) }
    let before = ringAt(from === 0 ? nodes[0] : base, from === 0 ? nodes[0] : base, norm(sub(nodes[first].p, nodes[from].p)), sides, phase)
    let prev = from, at: number | undefined = first
    while (at !== undefined) {
      const n: Node = nodes[at]
      const kids = [...n.kids].sort((a, b) => nodes[b].r - nodes[a].r)
      const next: number | undefined = kids[0]
      const dir = norm(sub(next !== undefined ? nodes[next].p : n.p, nodes[prev].p))
      const now = ringAt(n, nodes[prev], dir, sides, phase)
      for (let k = 0; k < sides; k++) index.push(before + k, now + k, before + k + 1, before + k + 1, now + k, now + k + 1)
      for (const k of kids.slice(1)) starts.push([at, k])
      before = now
      prev = at
      at = next
    }
  }
  return { bark: new Float32Array(verts), index: new Uint16Array(index) }
}
