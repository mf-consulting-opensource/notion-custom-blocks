// The place itself. React tells it which trees and days exist, where you are and what is
// growing; everything that moves is eased in here, frame by frame.
import type { Species } from "../grove.ts"
import { CELL, paintAtlas } from "./atlas.ts"
import { attributes, buffer, program, target, type GL, type Target } from "./gl.ts"
import { DAY, dayZ, height, lampSpot, onGround, pathX, treeSpot } from "./land.ts"
import { lightAt, type Light } from "./light.ts"
import { add, clamp, damp, dot, lerp, lerp3, lookAt, mul, multiply, norm, ortho, perspective, rng, smooth, sub, type M4, type V3 } from "./math.ts"
import * as S from "./shaders.ts"
import { BARK_STRIDE, buildTree, LEAF_STRIDE, type TreeMesh } from "./tree.ts"

export type SceneTree = { id: string; species: Species; seed: number; day: number; index: number; growth: number; size: number; flowers: number }
export type SceneDay = { day: number; lit: boolean }

type Look = { deep: V3; body: V3; accent: V3; heart: V3; barkA: V3; barkB: V3; paper: number; petal: V3 | null }
const LOOKS: Record<Species, Look> = {
  Morrowbloom: { deep: [0.60, 0.22, 0.34], body: [0.86, 0.46, 0.55], accent: [0.97, 0.76, 0.74], heart: [0.86, 0.34, 0.22], barkA: [0.10, 0.065, 0.06], barkB: [0.24, 0.16, 0.14], paper: 0, petal: [0.95, 0.60, 0.66] },
  Emberel: { deep: [0.25, 0.045, 0.02], body: [0.66, 0.17, 0.035], accent: [0.90, 0.42, 0.06], heart: [0, 0, 0], barkA: [0.11, 0.08, 0.06], barkB: [0.26, 0.19, 0.14], paper: 0, petal: [0.86, 0.30, 0.05] },
  Silverlin: { deep: [0.20, 0.22, 0.035], body: [0.52, 0.48, 0.09], accent: [0.80, 0.66, 0.16], heart: [0, 0, 0], barkA: [0.56, 0.54, 0.50], barkB: [0.80, 0.78, 0.72], paper: 1, petal: [0.82, 0.68, 0.18] },
  Fennspire: { deep: [0.015, 0.065, 0.055], body: [0.05, 0.17, 0.125], accent: [0.11, 0.27, 0.17], heart: [0, 0, 0], barkA: [0.09, 0.06, 0.045], barkB: [0.20, 0.13, 0.09], paper: 0, petal: null },
  Hollin: { deep: [0.035, 0.095, 0.022], body: [0.13, 0.27, 0.05], accent: [0.27, 0.39, 0.08], heart: [0, 0, 0], barkA: [0.09, 0.07, 0.05], barkB: [0.23, 0.18, 0.13], paper: 0, petal: null },
  Veilwood: { deep: [0.08, 0.15, 0.07], body: [0.27, 0.40, 0.19], accent: [0.46, 0.55, 0.27], heart: [0, 0, 0], barkA: [0.11, 0.09, 0.07], barkB: [0.26, 0.21, 0.16], paper: 0, petal: null },
}

type Built = { mesh: TreeMesh; bark: WebGLVertexArrayObject; leaf: WebGLVertexArrayObject; buffers: WebGLBuffer[] }
type Stand = SceneTree & { at: V3; turn: number; shown: number; scale: number; shimmer: number; key: string; wild?: boolean }
type Cam = { eye: V3; at: V3; fov: number }
type Pulse = { at: V3; start: number }

/** Height comes early in a life and fullness late, so half a session already looks like a tree. */
const grown = (g: number) => Math.pow(g, 0.74)

const MAX_PIXELS = 3.4e6
const NEAR = 0.12
const FAR = 190
const WILD: { species: Species; seed: number }[] = [
  { species: "Hollin", seed: 11 }, { species: "Fennspire", seed: 12 }, { species: "Hollin", seed: 13 }, { species: "Fennspire", seed: 15 }, { species: "Silverlin", seed: 16 },
]

export class Engine {
  readonly gl: GL
  light: Light = lightAt(new Date())
  /** The real clock, unless someone asked to see another hour. */
  clock: () => Date = () => new Date()
  still = false
  /** Called after each frame, for labels that follow a tree. */
  onFrame: (() => void) | null = null
  /** 0 walking, 1 fully with the growing tree. */
  focus = 0
  stats = { fps: 0, worst: 0, scale: 1, draws: 0, frames: [] as number[] }

  private programs: Record<string, ReturnType<typeof program>>
  private ubo: WebGLBuffer
  private g = new Float32Array(132)
  private built = new Map<string, Built>()
  private stands: Stand[] = []
  private wild: Stand[] = []
  private days: (SceneDay & { at: V3; glow: number })[] = []
  private walkTo = 0
  private walk = 0
  private growing: { id: string; growth: () => number; resting: boolean } | null = null
  private lens = 0
  private cam: Cam = { eye: [0, 5, 10], at: [0, 1, 0], fov: 0.66 }
  private pulse: Pulse | null = null
  private bursts: { at: V3; colour: V3; mode: 3 | 4; start: number; spread: number; n: number; size: number }[] = []
  private pointer: [number, number] = [0, 0]
  private ease: [number, number] = [0, 0]
  private wind = 1
  private time = 100
  private last = 0
  private raf = 0
  private raysOn = true
  private quality = 1
  private slow = 0
  private airDirty = true
  private airCount = 0
  private gone = false
  private view: { vp: M4; right: V3; up: V3; fwd: V3; tan: [number, number] } | null = null

  private vao: Record<string, WebGLVertexArrayObject> = {}
  private vbo: Record<string, WebGLBuffer> = {}
  private counts: Record<string, number> = {}
  private t: { scene: WebGLFramebuffer; colour: WebGLRenderbuffer; depthRb: WebGLRenderbuffer; resolved: Target; depth: WebGLTexture; chain: Target[]; spare: Target[]; rays: Target } | null = null
  private shadow!: { fbo: WebGLFramebuffer; tex: WebGLTexture; size: number }
  private format: number
  private w = 0
  private h = 0

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "high-performance", preserveDrawingBuffer: false })
    if (!gl) throw new Error("webgl2")
    this.gl = gl
    this.format = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float") ? gl.RGBA16F : gl.RGBA8
    const P = (a: string, b: string) => program(gl, a, b)
    this.programs = {
      ground: P(S.groundVS, S.groundFS), grass: P(S.grassVS, S.flatFS), bark: P(S.barkVS, S.barkFS), leaf: P(S.leafVS, S.leafFS),
      barkShadow: P(S.barkShadowVS, S.emptyFS), leafShadow: P(S.leafShadowVS, S.leafShadowFS), solid: P(S.solidVS, S.solidFS),
      solidShadow: P(S.solidShadowVS, S.emptyFS), flower: P(S.flowerVS, S.flowerFS), air: P(S.airVS, S.airFS), bird: P(S.birdVS, S.flatFS),
      sky: P(S.screenVS, S.skyFS), blur: P(S.screenVS, S.blurFS), rays: P(S.screenVS, S.raysFS), grade: P(S.screenVS, S.gradeFS),
    }
    this.ubo = buffer(gl, this.g.byteLength, gl.UNIFORM_BUFFER, gl.DYNAMIC_DRAW)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo)
    this.makeAtlas()
    this.makeShadow()
    this.makeGround()
    this.makeGrass()
    this.makeSolids()
    this.makeFlowers()
    this.makeAir()
    this.vao.screen = gl.createVertexArray()!
    const r = rng(404)
    this.wild = Array.from({ length: 30 }, (_, i) => {
      const w = WILD[i % WILD.length]
      return {
        id: `wild${i}`, species: w.species, seed: w.seed, key: `${w.species}${w.seed}`, day: 0, index: 0, growth: 1, size: r.range(0.95, 1.5), flowers: 0,
        at: [(i % 2 ? 1 : -1) * r.range(14, 30), 0, -(i / 30) * 84 + r.range(-2, 2)] as V3, turn: r() * 6.28, shown: 1, scale: 1, shimmer: 0, wild: true,
      }
    })
  }

  // ---- what React calls ----

  setTrees(list: SceneTree[]) {
    const old = new Map(this.stands.map((s) => [s.id, s]))
    const first = this.stands.length === 0
    this.stands = list.map((t) => {
      const was = old.get(t.id)
      return {
        ...t, at: treeSpot(t.day, t.index, t.seed), turn: rng(t.seed)() * 6.283, key: `${t.species}${t.seed}`,
        shown: was?.shown ?? (first ? t.growth : 0), scale: was?.scale ?? t.size, shimmer: was?.shimmer ?? 0,
      }
    })
    this.airDirty = true
    this.fillFlowers()
    this.wake()
  }

  setDays(days: SceneDay[]) {
    const old = new Map(this.days.map((d) => [d.day, d]))
    this.days = days.map((d) => ({ ...d, at: lampSpot(d.day), glow: old.get(d.day)?.glow ?? (d.lit ? 1 : 0) }))
    this.fillSolids()
    this.airDirty = true
    if (this.growing && this.focus < 0.02) this.yaw = this.clearView(this.growing.id)
    this.wake()
  }

  setWalk(day: number, jump = false) {
    this.walkTo = day
    if (jump || this.still) this.walk = day
    this.wake()
  }
  get walking() { return this.walk }

  /** The tree whose growth is read every frame, and which the camera keeps company. */
  setGrowing(g: { id: string; growth: () => number; resting: boolean } | null, jump = false) {
    if (g && g.id !== this.growing?.id) this.yaw = this.clearView(g.id)
    this.growing = g
    if (jump || this.still) this.focus = this.lens = g ? 1 : 0
    this.airDirty = true
    this.wake()
  }

  private yaw = 0
  /** From which side does the new tree stand most freely against the valley? */
  private clearView(id: string): number {
    const s = this.stands.find((t) => t.id === id)
    if (!s) return 0
    let best = 0, least = Infinity
    for (let yaw = -1.1; yaw <= 1.1; yaw += 0.05) {
      const eye = add(s.at, [Math.sin(yaw) * 11, 0, Math.cos(yaw) * 11])
      let cost = Math.abs(yaw) * 0.12
      for (const o of this.stands) {
        if (o.id === id) continue
        const d = sub(o.at, eye), far = Math.hypot(d[0], d[2])
        let a = Math.atan2(d[0], -d[2]) + yaw
        a = Math.atan2(Math.sin(a), Math.cos(a))
        cost += (far < 11 ? 2.5 : 11 / far) * Math.exp(-((a / (0.1 + 3.2 / far)) ** 2))
      }
      for (const l of this.days.slice(0, 3)) {
        const d = sub(l.at, eye), far = Math.hypot(d[0], d[2])
        let a = Math.atan2(d[0], -d[2]) + yaw
        a = Math.atan2(Math.sin(a), Math.cos(a))
        if (far < 11.5) cost += 3 * Math.exp(-((a / 0.3) ** 2))
      }
      if (cost < least) (least = cost), (best = yaw)
    }
    return best
  }

  setPointer(x: number, y: number) { this.pointer = [x, y] }

  /** The moment a tree joins the grove: a ring of light runs out through the grass. */
  celebrate(id: string) {
    const s = this.stands.find((t) => t.id === id)
    if (!s) return
    const b = this.built.get(s.key)
    this.pulse = { at: s.at, start: this.time }
    s.shimmer = 1
    const colour = LOOKS[s.species].petal ?? LOOKS[s.species].accent
    const crown = b ? b.mesh.crown : { y: 3, r: 2 }
    const scale = s.scale * lerp(0.3, 1, grown(s.shown))
    this.bursts.push({ at: add(s.at, [0, crown.y * scale, 0]), colour, mode: 3, start: this.time, spread: crown.r * scale * 1.5, n: 170, size: 0.055 })
    this.airDirty = true
    this.wake()
  }

  water(id: string) {
    const s = this.stands.find((t) => t.id === id)
    const b = s && this.built.get(s.key)
    if (!s || !b) return
    const scale = s.scale * lerp(0.3, 1, grown(s.shown))
    this.bursts.push({ at: add(s.at, [0, b.mesh.height * scale + 0.5, 0]), colour: [0.75, 0.9, 1.1], mode: 4, start: this.time, spread: b.mesh.crown.r * scale, n: 150, size: 0.022 })
    s.shimmer = Math.max(s.shimmer, 0.5)
    this.airDirty = true
    this.wake()
  }

  /** The tree under a point given in CSS pixels, nearest to you first. */
  pick(x: number, y: number): string | null {
    let best: string | null = null, near = Infinity
    for (const s of this.stands) {
      const b = this.built.get(s.key)
      if (!b || s.shown < 0.02) continue
      const scale = s.scale * lerp(0.3, 1, grown(s.shown))
      const c = this.project(add(s.at, [0, b.mesh.crown.y * scale, 0]))
      const foot = this.project(s.at)
      if (!c || !foot) continue
      const px = (this.canvas.clientHeight / 2 / Math.tan(this.cam.fov / 2)) / c.depth
      const rx = Math.max(16, b.mesh.crown.r * scale * 0.92 * px), ry = Math.max(16, (foot.y - c.y) * 0.8)
      const inCrown = ((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2 < 1
      const inStem = Math.abs(x - c.x) < Math.max(9, 0.25 * px) && y > c.y && y < foot.y + 6
      if ((inCrown || inStem) && c.depth < near) (near = c.depth), (best = s.id)
    }
    return best
  }

  /** Where the top of a tree is on screen, for its label. */
  topOf(id: string): { x: number; y: number } | null {
    const s = this.stands.find((t) => t.id === id)
    const b = s && this.built.get(s.key)
    if (!s || !b) return null
    return this.project(add(s.at, [0, b.mesh.height * s.scale * lerp(0.3, 1, grown(s.shown)), 0]))
  }

  private project(p: V3) {
    if (!this.view) return null
    const m = this.view.vp
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
    if (w < 0.3) return null
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w
    return { x: (x * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - y * 0.5) * this.canvas.clientHeight, depth: w }
  }

  start() {
    if (!this.raf && !this.gone) this.raf = requestAnimationFrame(this.frame)
  }
  stop() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.nap)
    this.raf = 0
  }
  dispose() {
    this.gone = true
    this.stop()
    this.gl.getExtension("WEBGL_lose_context")?.loseContext()
  }

  private nap = 0 as unknown as ReturnType<typeof setTimeout>
  private wake() {
    if (!this.still || this.gone) return
    clearTimeout(this.nap)
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.frame)
  }

  // ---- one-time geometry ----

  private makeAtlas() {
    const gl = this.gl
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintAtlas())
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 5)
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic")
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4)
  }

  private makeShadow() {
    const gl = this.gl, size = 2048
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0)
    gl.drawBuffers([gl.NONE])
    gl.readBuffer(gl.NONE)
    this.shadow = { fbo, tex, size }
  }

  private mesh(name: string, layout: [number, number][], data: Float32Array<ArrayBuffer>, index?: Uint16Array<ArrayBuffer>) {
    const gl = this.gl
    const vao = (this.vao[name] = gl.createVertexArray()!)
    gl.bindVertexArray(vao)
    attributes(gl, buffer(gl, data), layout)
    if (index) buffer(gl, index, gl.ELEMENT_ARRAY_BUFFER)
    this.counts[name] = index?.length ?? data.length / layout.reduce((s, [, n]) => s + n, 0)
  }
  private instanced(name: string, layout: [number, number][], data: Float32Array<ArrayBuffer>) {
    const gl = this.gl
    gl.bindVertexArray(this.vao[name])
    this.vbo[name] = buffer(gl, data, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW)
    attributes(gl, this.vbo[name], layout, 1)
    this.counts[`${name}#`] = data.length / layout.reduce((s, [, n]) => s + n, 0)
  }
  private refill(name: string, data: Float32Array<ArrayBuffer>, per: number) {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo[name])
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    this.counts[`${name}#`] = data.length / per
  }

  private makeGround() {
    // Fine near the path and near you, coarse toward the haze.
    const xs: number[] = [], zs: number[] = []
    for (let i = -48; i <= 48; i++) xs.push(Math.sign(i) * (Math.abs(i) * 0.34 + Math.pow(Math.abs(i) / 48, 3) * 62))
    // Some land behind you too: with a growing tree the view can turn sideways.
    for (let i = 24; i > 0; i--) zs.push(14 + i * 1.2 + Math.pow(i / 24, 2) * 60)
    for (let i = 0; i <= 120; i++) zs.push(14 - i * 0.42 - Math.pow(i / 120, 2.6) * 110)
    const data = new Float32Array(xs.length * zs.length * 2)
    zs.forEach((z, j) => xs.forEach((x, i) => data.set([x, z], (j * xs.length + i) * 2)))
    const index: number[] = []
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < xs.length - 1; i++) {
        const a = j * xs.length + i
        index.push(a, a + 1, a + xs.length, a + 1, a + xs.length + 1, a + xs.length)
      }
    this.mesh("ground", [[0, 2]], data, new Uint16Array(index))
  }

  private makeGrass() {
    const blade = new Float32Array([-1, 0, 1, 0, -1, 0.4, 1, 0.4, -1, 0.75, 1, 0.75, 0, 1])
    this.mesh("grass", [[0, 2]], blade)
    const r = rng(9), n = 46000
    this.instanced("grass", [[1, 4]], Float32Array.from({ length: n * 4 }, () => r()))
  }

  private makeSolids() {
    // A river stone, and a lamp: stone foot, paper drum, stone cap.
    const r = rng(21)
    const lathe = (profile: [number, number, number][], sides: number, wobble: number) => {
      const v: number[] = [], idx: number[] = []
      profile.forEach(([rad, y, m], j) => {
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * 6.28318
          const w = 1 + wobble * (Math.sin(a * 2 + y * 3) * 0.6 + Math.sin(a * 3 + 1.3) * 0.4)
          const p = profile[Math.max(0, j - 1)], q = profile[Math.min(profile.length - 1, j + 1)]
          const n = norm([Math.cos(a) * (q[1] - p[1]), -(q[0] - p[0]), Math.sin(a) * (q[1] - p[1])])
          v.push(Math.cos(a) * rad * w, y, Math.sin(a) * rad * w, ...n, m)
        }
      })
      for (let j = 0; j < profile.length - 1; j++)
        for (let i = 0; i < sides; i++) {
          const a = j * (sides + 1) + i
          idx.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2)
        }
      return [new Float32Array(v), new Uint16Array(idx)] as const
    }
    const dome = (r0: number, y0: number, y1: number, m: number, n = 8): [number, number, number][] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = -Math.PI / 2 + (i / n) * Math.PI
        return [Math.max(0.0001, Math.cos(a) * r0), (y0 + y1) / 2 + (Math.sin(a) * (y1 - y0)) / 2, m]
      })
    const layout: [number, number][] = [[0, 3], [1, 3], [2, 1]]
    const inst: [number, number][] = [[3, 4], [4, 4]]
    const stone = lathe(dome(1, -1, 1, 0, 9), 14, 0.1)
    this.mesh("stone", layout, stone[0], stone[1])
    this.instanced("stone", inst, new Float32Array(8))
    const lamp = lathe([...dome(0.21, -0.06, 0.15, 0, 6), [0.1, 0.15, 0], ...dome(0.175, 0.14, 0.5, 1, 10), [0.09, 0.5, 0], ...dome(0.25, 0.47, 0.6, 0, 6)], 20, 0.035)
    this.mesh("lamp", layout, lamp[0], lamp[1])
    this.instanced("lamp", inst, new Float32Array(8))
    void r
  }

  private fillSolids() {
    const stones: number[] = []
    const r = rng(5)
    for (let i = -14; i < 190; i++) {
      // Stepping stones down the path, and a few sitting in the meadow.
      const z = -i * 0.98 + r.range(-0.12, 0.12)
      const s = r.range(0.24, 0.36)
      const x = pathX(z) + (i % 2 ? 0.2 : -0.2) + r.range(-0.1, 0.1)
      stones.push(x, height(x, z) + 0.0, z, r() * 6.28, s * 1.2, 0.045, s, 0)
      if (i % 4 === 0) {
        const bx = pathX(z) + r.sign() * r.range(1.6, 6), bs = r.range(0.12, 0.4)
        const turn = r() * 6.28
        if (this.stands.some((s) => Math.hypot(s.at[0] - bx, s.at[2] - z) < 2.4)) continue // never where something grows
        stones.push(bx, height(bx, z) + bs * 0.12, z, turn, bs * 1.3, bs * 0.62, bs, 0)
      }
    }
    this.refill("stone", new Float32Array(stones), 8)
    this.fillLamps()
  }
  private fillLamps() {
    this.refill("lamp", new Float32Array(this.days.flatMap((d) => [...d.at, d.day * 1.7, 1.25, 1.25, 1.25, d.glow])), 8)
  }

  private makeFlowers() {
    this.mesh("flower", [[0, 2]], new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))
    this.instanced("flower", [[1, 4], [2, 4]], new Float32Array(8))
    this.fillFlowers()
  }
  private fillFlowers() {
    const r = rng(31), out: number[] = []
    for (let i = 0; i < 3600; i++) {
      const bell = r() < 0.3
      out.push(r(), r(), 0, 0, bell ? CELL.bell : CELL.daisy, (bell ? 0.3 : 0.135) * r.range(0.8, 1.25), bell ? 2 : r() < 0.72 ? 0 : 1, r())
    }
    // Watering leaves something behind: a few more flowers around the foot each time.
    for (const s of this.stands) {
      const q = rng(s.seed + 5)
      for (let i = 0; i < Math.min(48, s.flowers * 9); i++) {
        const a = q() * 6.283, d = 0.45 + q() * (0.7 + s.flowers * 0.12)
        out.push(s.at[0] + Math.cos(a) * d, s.at[2] + Math.sin(a) * d, 1, -1, i % 4 ? CELL.daisy : CELL.bell, i % 4 ? 0.19 : 0.32, i % 4 ? (i % 3 ? 0 : 3) : 2, q())
      }
    }
    this.refill("flower", new Float32Array(out), 8)
  }

  private makeAir() {
    this.mesh("air", [[0, 2]], new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))
    this.instanced("air", [[1, 4], [2, 4], [3, 4]], new Float32Array(12))
    this.mesh("bird", [[0, 3]], new Float32Array([
      0, 0, 0.42, 0.06, 0, 0, 0, 0, -0.5, 0, 0, 0.42, -0.06, 0, 0, 0, 0, -0.5,
      0.04, 0, 0.16, 0.62, 0, 0.1, 0.04, 0, -0.14, 0.62, 0, 0.1, 1.25, 0, -0.22, 0.04, 0, -0.14,
      -0.04, 0, 0.16, -0.62, 0, 0.1, -0.04, 0, -0.14, -0.62, 0, 0.1, -1.25, 0, -0.22, -0.04, 0, -0.14,
    ]))
  }

  private fillAir() {
    const r = rng(63), out: number[] = []
    for (let i = 0; i < 170; i++) out.push(r(), r(), r(), 0.04, 1, 1, 1, 1, 1, r(), 0, 0)
    for (const s of this.stands) {
      const petal = LOOKS[s.species].petal, b = this.built.get(s.key)
      if (!petal || !b || s.growth < 0.6 || Math.abs(dayZ(s.day) - dayZ(this.walk)) > 34) continue
      const q = rng(s.seed), y = b.mesh.crown.y * s.scale
      for (let i = 0; i < (s.species === "Morrowbloom" ? 18 : 9); i++) out.push(s.at[0], s.at[1] + y * q.range(0.8, 1.2), s.at[2], q.range(0.045, 0.07), ...petal, b.mesh.crown.r * s.scale * 0.8, 2, q(), q.range(9, 15), 0)
    }
    this.bursts = this.bursts.filter((b) => this.time - b.start < 9)
    for (const b of this.bursts)
      for (let i = 0; i < b.n; i++) out.push(...b.at, b.size * r.range(0.7, 1.3), ...mul(b.colour, r.range(0.8, 1.1)), b.spread, b.mode, r(), b.mode === 3 ? r.range(4.5, 7.5) : 0.95, b.start)
    this.airFixed = out
    this.airDirty = false
  }
  private airFixed: number[] = []

  private tree(s: { key: string; species: Species; seed: number }): Built | null {
    const ready = this.built.get(s.key)
    if (ready) return ready
    // A few milliseconds per frame at most, nearest trees first.
    if (performance.now() - this.frameStart > 7 && this.built.size > 0 && !this.still) return null
    const gl = this.gl
    const mesh = buildTree(s.species, s.seed)
    const buffers: WebGLBuffer[] = []
    const bark = gl.createVertexArray()!
    gl.bindVertexArray(bark)
    buffers.push(buffer(gl, mesh.bark as Float32Array<ArrayBuffer>))
    attributes(gl, buffers[0], [[0, 3], [1, 3], [2, 3], [3, 4]])
    buffers.push(buffer(gl, mesh.index as Uint16Array<ArrayBuffer>, gl.ELEMENT_ARRAY_BUFFER))
    const leaf = gl.createVertexArray()!
    gl.bindVertexArray(leaf)
    buffers.push(buffer(gl, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])))
    attributes(gl, buffers[2], [[0, 2]])
    buffers.push(buffer(gl, mesh.leaves as Float32Array<ArrayBuffer>))
    attributes(gl, buffers[3], [[1, 4], [2, 4], [3, 4], [4, 1]], 1)
    gl.bindVertexArray(null)
    const b = { mesh, bark, leaf, buffers }
    this.built.set(s.key, b)
    this.airDirty = true
    void BARK_STRIDE
    void LEAF_STRIDE
    return b
  }

  // ---- size ----

  private resize() {
    const gl = this.gl
    const cw = Math.max(1, this.canvas.clientWidth), ch = Math.max(1, this.canvas.clientHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (cw * ch))) * this.quality
    const w = Math.max(2, Math.round(cw * scale)), h = Math.max(2, Math.round(ch * scale))
    if (w === this.w && h === this.h) return
    this.w = w
    this.h = h
    this.stats.scale = scale
    this.canvas.width = w
    this.canvas.height = h
    if (this.t) {
      gl.deleteFramebuffer(this.t.scene)
      gl.deleteRenderbuffer(this.t.colour)
      gl.deleteRenderbuffer(this.t.depthRb)
      gl.deleteTexture(this.t.depth)
      for (const x of [this.t.resolved, ...this.t.chain, ...this.t.spare, this.t.rays]) gl.deleteFramebuffer(x.fbo), gl.deleteTexture(x.tex)
    }
    gl.activeTexture(gl.TEXTURE8)
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number)
    const rb = (format: number) => {
      const b = gl.createRenderbuffer()!
      gl.bindRenderbuffer(gl.RENDERBUFFER, b)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h)
      return b
    }
    const colour = rb(this.format), depthRb = rb(gl.DEPTH_COMPONENT24)
    const scene = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb)
    const resolved = target(gl, w, h, this.format)
    const depth = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, depth)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
    const at = (d: number) => target(gl, Math.max(2, w >> d), Math.max(2, h >> d), this.format)
    // chain 0 is the soft picture for depth of field, 1.. the glow
    this.t = { scene, colour, depthRb, resolved, depth, chain: [at(1), at(2), at(3), at(4), at(5)], spare: [at(3), at(4)], rays: at(2) }
  }

  // ---- every frame ----

  private frameStart = 0
  private frame = (now: number) => {
    this.raf = 0
    if (this.gone || this.gl.isContextLost()) return
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60
    if (this.last) this.measure(now - this.last)
    this.last = now
    this.frameStart = performance.now()
    if (!this.still) this.time += dt
    this.resize()
    this.move(dt)
    this.draw()
    this.onFrame?.()
    if (this.still) this.nap = setTimeout(() => (this.raf = requestAnimationFrame(this.frame)), this.growing ? 1000 : 4000)
    else this.raf = requestAnimationFrame(this.frame)
  }

  private measure(ms: number) {
    const f = this.stats.frames
    f.push(ms)
    if (f.length > 600) f.shift()
    // Trade sharpness for smoothness if this screen is too much for this machine.
    this.slow = ms > 19.5 && ms < 120 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
    if (this.slow > 45 && this.quality > 0.55 && !this.still) {
      this.quality *= 0.86
      this.slow = 0
    }
  }

  private move(dt: number) {
    const snap = this.still
    const to = (a: number, b: number, rate: number) => (snap ? b : damp(a, b, rate, dt))
    this.light = lightAt(this.clock())
    this.walk = to(this.walk, this.walkTo, 2.1)
    const g = this.growing
    // A longer, softer journey than plain easing: slow to leave, slow to arrive.
    this.lens = to(this.lens, g ? 1 : 0, g ? 1.15 : 0.8)
    this.focus = to(this.focus, this.lens, 2.4)
    this.wind = to(this.wind, this.still ? 0 : g?.resting ? 0.22 : 1, 1.2)
    this.ease = [to(this.ease[0], this.pointer[0], 1.6), to(this.ease[1], this.pointer[1], 1.6)]
    let glow = false
    for (const d of this.days) {
      const next = to(d.glow, d.lit ? 1 : 0, 1.6)
      if (Math.abs(next - d.glow) > 0.0005) glow = true
      d.glow = next
    }
    if (glow) this.fillLamps()
    for (const s of this.stands) {
      const live = g?.id === s.id
      s.shown = live ? Math.max(g.growth(), 0.0001) : to(s.shown, s.growth, 1.4)
      s.scale = to(s.scale, s.size, 1)
      s.shimmer = to(s.shimmer, 0, 0.75)
    }
    if (this.pulse && this.time - this.pulse.start > 9) this.pulse = null
    this.camera()
    if (this.airDirty) this.fillAir()
  }

  private camera() {
    const aspect = this.w / this.h
    const z = dayZ(this.walk)
    const sway = this.still ? 0 : 1
    const bx = Math.sin(this.time * 0.11) * 0.16 * sway + this.ease[0] * 0.5, by = Math.sin(this.time * 0.083 + 1) * 0.07 * sway - this.ease[1] * 0.16
    // Standing above the path, a little to its right, looking along the days.
    const wide = smooth(1.2, 2.1, aspect)
    const ex = pathX(z + 8) * 0.55 + pathX(z - 4) * 0.45 - 0.35
    const eye: V3 = [ex + bx, height(ex, z + 10.6) + 4.9 + by, z + 10.6]
    const ax = pathX(z - 13) * 0.5 + ex * 0.5 - lerp(0.2, 1.5, wide)
    const rest: Cam = { eye, at: [ax + bx * 0.3, height(ax, z - 13) + 3.9, z - 13], fov: lerp(0.84, 0.66, smooth(0.9, 1.9, aspect)) }
    const s = this.growing ? this.stands.find((t) => t.id === this.growing!.id) : this.lastFocus
    if (s) this.lastFocus = s
    if (s && this.focus > 0.0005) {
      const b = this.built.get(s.key)
      const tall = (b?.mesh.height ?? 5) * s.scale
      // The stem reaches its height faster than its scale suggests; this follows the visible top.
      const now = Math.max(0.05, tall * lerp(0.3, 1, smooth(0, 1, grown(s.shown))) * smooth(-0.05, 0.8, grown(s.shown)) * 1.02)
      const tight = smooth(1.4, 0.8, aspect)
      const back = 1.25 + now * (2.2 + tight * 0.7)
      const yaw = this.yaw + bx * 0.05
      const close: Cam = {
        eye: add(s.at, [Math.sin(yaw) * back, 0.62 + now * 0.26 + by * 0.3, Math.cos(yaw) * back]),
        at: add(s.at, [0, now * 0.44 - 0.05 - back * 0.02, 0]),
        fov: 0.62,
      }
      const ground = height(close.eye[0], close.eye[2]) + 0.3
      close.eye[1] = Math.max(close.eye[1], ground)
      const k = smooth(0, 1, this.focus)
      this.cam = { eye: lerp3(rest.eye, close.eye, k), at: lerp3(rest.at, close.at, k), fov: lerp(rest.fov, close.fov, k) }
    } else this.cam = rest
    const { view, right, up, fwd } = lookAt(this.cam.eye, this.cam.at)
    const ty = Math.tan(this.cam.fov / 2)
    this.view = { vp: multiply(perspective(this.cam.fov, aspect, NEAR, FAR), view), right, up, fwd, tan: [ty * aspect, ty] }
  }
  private lastFocus: Stand | undefined

  private draw() {
    const gl = this.gl, t = this.t!, v = this.view!, L = this.light, P = this.programs
    const { eye } = this.cam
    const focused = smooth(0, 1, this.focus)

    // Sun's view, fitted around what you are looking at.
    const reach = lerp(17, 8, focused)
    const centre = focused > 0.5 && this.lastFocus ? lerp3(this.lastFocus.at, add(this.lastFocus.at, [0, 2, -1]), 0.5) : onGround(pathX(dayZ(this.walk) - 6), dayZ(this.walk) - 6.5)
    const texel = (reach * 2) / this.shadow.size
    const sunView = lookAt(add(centre, mul(L.dir, 40)), centre)
    // Snap to whole texels so shadows do not crawl while the camera drifts.
    const sx = Math.round(dot(centre, sunView.right) / texel) * texel - dot(centre, sunView.right), sy = Math.round(dot(centre, sunView.up) / texel) * texel - dot(centre, sunView.up)
    const c2 = add(centre, add(mul(sunView.right, sx), mul(sunView.up, sy)))
    const sm = multiply(ortho(reach, reach, 2, 85), lookAt(add(c2, mul(L.dir, 40)), c2).view)

    // Lamps near the eye light what is around them.
    const lit = this.days.filter((d) => d.glow > 0.01).map((d) => ({ d, far: Math.hypot(d.at[0] - eye[0], d.at[2] - (eye[2] - 8)) })).sort((a, b) => a.far - b.far).slice(0, 14)
    const G = this.g
    G.set(v.vp, 0)
    G.set(sm, 16)
    G.set([...eye, this.time], 32)
    G.set([...L.dir, L.night], 36)
    G.set([...L.sun, this.wind], 40)
    const bed = this.lastFocus
    G.set([...L.ambTop, bed?.at[0] ?? 0], 44)
    G.set([...L.ambLow, bed?.at[2] ?? 0], 48)
    const fog = lerp3(L.low, L.mid, 0.5)
    G.set([...fog, 0.0125 * L.haze], 52)
    G.set([...lerp3(L.low, norm(L.sun), 0.35), bed ? lerp(0, 0.62 + 0.25 * bed.shown, focused) : 0], 56)
    G.set(this.pulse ? [...this.pulse.at, this.time - this.pulse.start] : [0, 0, 0, -1], 60)
    const extra = this.seedLight()
    G.set([Math.min(16, lit.length + (extra ? 1 : 0)), 1 / this.shadow.size, this.w, this.h], 64)
    lit.forEach(({ d }, i) => G.set([d.at[0], d.at[1] + 0.42, d.at[2], d.glow * lerp(0.12, 0.8, L.night) * (0.94 + 0.06 * Math.sin(this.time * 2.1 + d.day * 5))], 68 + i * 4))
    if (extra) G.set(extra, 68 + lit.length * 4)
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo)
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, G)

    // Which trees, and how many of their leaves, matter from here.
    const list: { s: Stand; b: Built; d: number; n: number; thin: number }[] = []
    const zEye = eye[2]
    const everyone = [...this.stands, ...this.wild].map((s) => {
      const at: V3 = s.wild ? this.wildSpot(s, zEye) : s.at
      const rel = sub(at, eye)
      return { s, at, d: Math.hypot(rel[0], rel[2]), ahead: dot(rel, v.fwd), side: Math.abs(dot(rel, v.right)) }
    }).filter((x) => x.s.shown > 0.0002 && x.ahead > -5 && x.d < (x.s.wild ? 82 : 120) && x.side < Math.max(4, x.ahead) * v.tan[0] + 6).sort((a, b) => a.d - b.d)
    for (const x of everyone) {
      const b = this.tree(x.s)
      if (!b) continue
      const px = (this.h / 2 / v.tan[1]) / Math.max(2, x.d)
      const keep = clamp((px / 62) * (x.s.wild ? 0.75 : 1.05), 0.13, 1)
      if (x.s.wild) x.s.at = x.at
      list.push({ s: x.s, b, d: x.d, n: x.s.shown > 0.992 ? Math.ceil(b.mesh.grownLeaves * keep) : b.mesh.leafCount, thin: x.s.shown <= 0.992 ? 1 : Math.pow(1 / keep, 0.42) })
    }

    gl.activeTexture(gl.TEXTURE2) // shadow map must not be bound while it is written
    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.depthFunc(gl.LEQUAL)

    // 1. shadows
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo)
    gl.viewport(0, 0, this.shadow.size, this.shadow.size)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1.5, 3)
    const casts = list.filter((x) => Math.hypot(x.s.at[0] - centre[0], x.s.at[2] - centre[2]) < reach * 1.9)
    const sunCam = lookAt(add(centre, mul(L.dir, 40)), centre)
    this.trees(casts, P.barkShadow, P.leafShadow, sunCam.right, sunCam.up)
    P.solidShadow.use()
    for (const n of ["lamp", "stone"]) this.instances(n)
    gl.disable(gl.POLYGON_OFFSET_FILL)

    // 2. the place
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.scene)
    gl.viewport(0, 0, this.w, this.h)
    gl.clearColor(...fog, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const shadowed = (p: ReturnType<typeof program>) => (p.use(), p.tex("uShadow", 0), p.tex("uAtlas", 1), p)
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    this.trees(list, shadowed(P.bark), shadowed(P.leaf), v.right, v.up)
    let p = shadowed(P.flower)
    const front = this.patchCentre(6.5)
    p.set("uRight", ...v.right)
    p.set("uUp", ...v.up)
    p.set("uPatch", front[0], front[1], 30, 1)
    this.instances("flower", gl.TRIANGLE_STRIP)
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    shadowed(P.solid)
    for (const n of ["lamp", "stone"]) this.instances(n)
    p = shadowed(P.grass)
    const near = this.patchCentre(lerp(6, 1.6, focused))
    p.set("uPatch", near[0], near[1], lerp(19, 8, focused), lerp(1, 0.82, focused))
    this.instances("grass", gl.TRIANGLE_STRIP)
    const far = this.patchCentre(lerp(17, 10, focused))
    p.set("uPatch", far[0], far[1], lerp(52, 30, focused), lerp(1.6, 1.25, focused))
    this.instances("grass", gl.TRIANGLE_STRIP)
    p = shadowed(P.ground)
    p.set("uCentre", Math.round(eye[0] / 2) * 2, Math.round((eye[2] - 10.6) / 2) * 2)
    gl.bindVertexArray(this.vao.ground)
    gl.drawElements(gl.TRIANGLES, this.counts.ground, gl.UNSIGNED_SHORT, 0)
    this.birds()
    gl.depthMask(false)
    p = P.sky
    p.use()
    p.set("uRight", ...v.right)
    p.set("uUp", ...v.up)
    p.set("uFwd", ...v.fwd)
    p.set("uTan", ...v.tan)
    for (const [n, c] of [["uTop", L.top], ["uMid", L.mid], ["uLow", L.low], ["uCloud", L.cloud], ["uSunDir", L.sunDir], ["uMoonDir", L.moonDir]] as const) p.set(n, ...c)
    this.screen()
    this.air()
    gl.depthMask(true)

    // 3. resolve, soften, glow, grade
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.scene)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.resolved.fbo)
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    gl.disable(gl.DEPTH_TEST)
    P.blur.use()
    P.blur.tex("uTex", 3)
    const pass = (from: Target, to: Target, cut = 0) => {
      this.bind(3, from.tex)
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo)
      gl.viewport(0, 0, to.w, to.h)
      P.blur.set("uStep", 1 / from.w, 1 / from.h)
      P.blur.set("uCut", cut)
      this.screen()
    }
    pass(t.resolved, t.chain[0])
    pass(t.chain[0], t.chain[1], lerp(1.15, 0.5, L.night))
    pass(t.chain[1], t.chain[2])
    pass(t.chain[2], t.spare[0])
    pass(t.spare[0], t.chain[2])
    pass(t.chain[2], t.chain[3])
    pass(t.chain[3], t.chain[4])
    pass(t.chain[4], t.spare[1])
    // Shafts of light, only while the sun is in or near the picture.
    const sunAt = this.project(add(eye, mul(L.sunDir, 100)))
    const on = sunAt ? smooth(-0.04, 0.05, L.sunDir[1]) * lerp(0.42, 0.26, this.focus) : 0
    P.rays.use()
    P.rays.tex("uTex", 3)
    P.rays.tex("uDepth", 4)
    this.bind(3, t.chain[0].tex)
    this.bind(4, t.depth)
    P.rays.set("uAt", (sunAt?.x ?? 0) / this.canvas.clientWidth, 1 - (sunAt?.y ?? 0) / this.canvas.clientHeight, this.raysOn ? on : 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.rays.fbo)
    gl.viewport(0, 0, t.rays.w, t.rays.h)
    this.screen()

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.w, this.h)
    P.grade.use()
    ;[["uScene", t.resolved.tex], ["uSoft", t.chain[0].tex], ["uBloom", t.chain[2].tex], ["uBloom2", t.spare[1].tex], ["uRays", t.rays.tex], ["uDepth", t.depth]].forEach(([n, x], i) => {
      P.grade.tex(n as string, 3 + i)
      this.bind(3 + i, x as WebGLTexture)
    })
    const focusAt = this.lastFocus ? Math.max(0.6, Math.hypot(...sub(this.lastFocus.at, eye))) : 10
    P.grade.set("uLens", focusAt, focused, NEAR, FAR)
    P.grade.set("uMood", 1, this.time, focused, L.night)
    P.grade.set("uPx", 1 / this.h * (this.h / this.w), 1 / this.h)
    this.screen()
  }

  private bind(unit: number, tex: WebGLTexture) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit)
    this.gl.bindTexture(this.gl.TEXTURE_2D, tex)
  }
  private screen() {
    this.gl.bindVertexArray(this.vao.screen)
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3)
  }
  private instances(name: string, mode: number = this.gl.TRIANGLES) {
    const gl = this.gl, n = this.counts[`${name}#`]
    if (!n) return
    gl.bindVertexArray(this.vao[name])
    if (mode === gl.TRIANGLES) gl.drawElementsInstanced(mode, this.counts[name], gl.UNSIGNED_SHORT, 0, n)
    else gl.drawArraysInstanced(mode, 0, this.counts[name], n)
  }
  /** A point on the ground ahead of the eye, for the patches of grass that travel with it. */
  private patchCentre(ahead: number): [number, number] {
    const f = this.view!.fwd, l = Math.hypot(f[0], f[2]) || 1
    return [this.cam.eye[0] + (f[0] / l) * ahead, this.cam.eye[2] + (f[2] / l) * ahead]
  }
  /** The old wood around the grove repeats as you walk, so the valley has no end. */
  private wildSpot(s: Stand, zEye: number): V3 {
    const span = 84, base = this.wildBase.get(s.id) ?? (this.wildBase.set(s.id, [...s.at]), s.at)
    let z = base[2]
    while (z > zEye + 6) z -= span
    while (z < zEye + 6 - span) z += span
    return onGround(pathX(z) + base[0], z)
  }
  private wildBase = new Map<string, V3>()

  /** A tree that stands right at the lens would hide the day behind it, so it dissolves as you pass. */
  private near(s: Stand): number {
    if (this.growing?.id === s.id || (this.focus > 0.02 && s === this.lastFocus)) return 1
    const d = Math.hypot(s.at[0] - this.cam.eye[0], s.at[2] - this.cam.eye[2])
    return lerp(smooth(5.2, 8.2, d), smooth(1.2, 2.6, d), smooth(0, 1, this.focus))
  }

  private trees(list: { s: Stand; b: Built; n: number; thin: number }[], bark: ReturnType<typeof program>, leaf: ReturnType<typeof program>, right: V3, up: V3) {
    const gl = this.gl
    bark.use()
    for (const { s, b } of list) {
      const k = LOOKS[s.species]
      bark.set("uPlace", ...s.at, s.turn)
      bark.set("uTree", grown(s.shown), s.scale, s.turn * 3, s.shimmer)
      bark.set("uBarkA", ...k.barkA)
      bark.set("uBarkB", ...k.barkB)
      bark.set("uPaper", k.paper)
      bark.set("uFade", this.near(s))
      gl.bindVertexArray(b.bark)
      gl.drawElements(gl.TRIANGLES, b.mesh.index.length, gl.UNSIGNED_SHORT, 0)
    }
    leaf.use()
    leaf.tex("uAtlas", 1)
    leaf.set("uRight", ...right)
    leaf.set("uUp", ...up)
    for (const { s, b, n, thin } of list) {
      const k = LOOKS[s.species]
      const hue = s.wild ? 0 : (rng(s.seed + 1)() - 0.5) * 0.26
      const tint = (c: V3): V3 => (s.wild ? lerp3(c, [0.07, 0.15, 0.06], 0.3) : [c[0] * (1 + hue), c[1] * (1 - hue * 0.35), c[2] * (1 - hue * 0.5)])
      leaf.set("uPlace", ...s.at, s.turn)
      leaf.set("uTree", grown(s.shown), s.scale, s.turn * 3, s.shimmer)
      leaf.set("uLeaf", CELL[s.species], CELL.seedling, thin, 0)
      leaf.set("uA", ...tint(k.deep))
      leaf.set("uB", ...tint(k.body))
      leaf.set("uC", ...tint(k.accent))
      leaf.set("uHeart", ...k.heart)
      leaf.set("uFade", this.near(s))
      gl.bindVertexArray(b.leaf)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
    }
  }

  /** A seed in the ground has a little light of its own, until it has leaves to show instead. */
  private seedLight(): number[] | null {
    const s = this.growing && this.lastFocus
    if (!s) return null
    const last = smooth(0.84, 1, s.shown) * (s.shown < 1 ? 1 : 0.35)
    const k = (1 - smooth(0.02, 0.3, s.shown)) * 0.16 + last * 0.3 * lerp(0.5, 1, this.light.night)
    return k > 0.004 ? [s.at[0] + 0.1, s.at[1] + 0.12 + last * 1.4, s.at[2] + 0.25, k * this.focus] : null
  }

  private air() {
    const gl = this.gl, v = this.view!, night = this.light.night
    const out = [...this.airFixed]
    for (const d of this.days) {
      if (d.glow < 0.02) continue
      const flick = 0.93 + 0.07 * Math.sin(this.time * 2.1 + d.day * 5)
      out.push(d.at[0], d.at[1] + 0.4, d.at[2], lerp(0.55, 1.35, night), 1, 0.55, 0.2, d.glow * flick * lerp(0.22, 0.5, night), 0, 0, 0, 0)
    }
    const s = this.growing && this.lastFocus
    if (s) {
      const k = (1 - smooth(0.0, 0.2, s.shown)) * this.focus
      if (k > 0.01) out.push(s.at[0], s.at[1] + 0.07, s.at[2], 0.3, 1, 0.8, 0.4, k * (0.8 + 0.2 * Math.sin(this.time * 1.7)), 0, 0, 0, 0)
    }
    this.refill("air", new Float32Array(out), 12)
    this.airCount = out.length / 12
    const p = this.programs.air
    p.use()
    p.set("uRight", ...v.right)
    p.set("uUp", ...v.up)
    const c = this.patchCentre(lerp(9, 4, this.focus))
    p.set("uBox", c[0], 0, c[1])
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.instances("air", gl.TRIANGLE_STRIP)
    gl.disable(gl.BLEND)
    void this.airCount
  }

  private birds() {
    if (this.still || this.light.night > 0.75) return
    const p = this.programs.bird, gl = this.gl
    p.use()
    gl.bindVertexArray(this.vao.bird)
    const period = 46
    const turn = Math.floor(this.time / period), k = (this.time % period) / 24
    if (k > 1) return
    const r = rng(turn + 3)
    const dir = r.sign(), n = 1 + Math.floor(r() * 3.2), high = r.range(8, 12), deep = r.range(24, 38)
    for (let i = 0; i < n; i++) {
      const x = this.cam.eye[0] + dir * (k * 2 - 1) * deep * 1.15 - dir * i * 1.5 + Math.sin(k * 7 + i) * 0.4
      const z = this.cam.eye[2] - deep + Math.sin(k * 3.1 + turn) * 5 - i * 0.9
      const y = this.cam.eye[1] + high * 0.55 + Math.sin(k * 5 + i * 0.7) * 0.7 + (i % 2) * 0.5
      const glide = smooth(0.1, 0.5, Math.sin(this.time * 0.55 + i * 1.3))
      p.set("uBird", x, y, z, 0.5)
      p.set("uWay", dir, Math.cos(k * 3.1 + turn) * 0.25, Math.sin(this.time * 8.4 + i * 2) * glide + 0.14 * (1 - glide), 0)
      gl.disable(gl.CULL_FACE)
      gl.drawArrays(gl.TRIANGLES, 0, this.counts.bird)
    }
  }
}

export { DAY }
