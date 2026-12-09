// The browser side: canvas sizing, input, the frame loop, modes (title, play, paused, dead, stats).

import { type Art, makeArt } from "./art.ts"
import { createAutopilot, type Autopilot } from "./autopilot.ts"
import { drawText, textWidth } from "./font.ts"
import { tenths } from "./format.ts"
import { createStepper, type Stepper } from "./loop.ts"
import { type Camera, createRenderer, type Frame, type Renderer } from "./render.ts"
import { type Board, drawDeath, drawEffects, drawHud, drawPause, drawStats, drawTitle, HUD_H, type SaveState } from "./screens.ts"
import { createSound } from "./sound.ts"
import { createWorld, type Input, NO_INPUT, step, type World } from "./world.ts"

export type RunResult = {
  key: string
  time: number
  kills: number
  killsTotal: number
  secrets: number
  secretsTotal: number
  finished: boolean
  autopilot: boolean
}

export type GameHooks = {
  onRunEnd(run: RunResult): void
  onRetrySave(): void
}

export type Game = {
  setBoard(board: Board): void
  setSave(save: SaveState): void
  setPlayer(name: string): void
  destroy(): void
}

type Mode = "title" | "play" | "paused" | "dead" | "stats"

const BASE_H = 200
const MIN_W = 280
const MAX_W = 560
const LOOK_PER_PX = 0.0055
const DRAG_THRESHOLD = 8

/** Internal resolution for a CSS box: 200 rows normally, square pixels always. */
export function internalSize(cssW: number, cssH: number): { w: number; h: number } {
  const aspect = Math.max(0.3, cssW / Math.max(1, cssH))
  let w = Math.round(BASE_H * aspect)
  let h = BASE_H
  if (w < MIN_W) {
    w = MIN_W
    h = Math.round(MIN_W / aspect)
  } else if (w > MAX_W) {
    w = MAX_W
    h = Math.max(120, Math.round(MAX_W / aspect))
  }
  return { w, h }
}

const KEYS: Record<string, keyof Input | "use" | "w1" | "w2"> = {
  KeyW: "forward", ArrowUp: "forward",
  KeyS: "back", ArrowDown: "back",
  ArrowLeft: "turnLeft", ArrowRight: "turnRight",
  KeyA: "strafeLeft", KeyQ: "strafeLeft", KeyD: "strafeRight",
  Space: "fire", ControlLeft: "fire", ControlRight: "fire",
  KeyE: "use", Enter: "use",
  Digit1: "w1", Digit2: "w2",
}
const OTHER_KEYS = new Set(["KeyM", "KeyF", "KeyR", "KeyP", "Escape", "Tab"])

export function startGame(canvas: HTMLCanvasElement, hooks: GameHooks): Game {
  const ctx = canvas.getContext("2d", { alpha: false })!
  const art: Art = makeArt()
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")
  const sound = createSound()
  let reducedMotion = reduced?.matches ?? false
  const onReduced = () => (reducedMotion = reduced?.matches ?? false)
  reduced?.addEventListener?.("change", onReduced)

  let mode: Mode = "title"
  let modeSince = 0
  let board: Board = { status: "loading" }
  let save: SaveState = { status: "idle" }
  let player = "PLAYER"
  let showStats = false

  // Title backdrop: its own world, so the attract camera never touches a real run.
  const attract = createWorld()
  for (const d of attract.doors) if (d.kind === "door") d.open = 1
  const attractRenderer = createRenderer(art, attract.level, attract.grid)

  let world: World = createWorld()
  let renderer: Renderer = createRenderer(art, world.level, world.grid)
  let bot: Autopilot | null = null
  let usedAutopilot = false
  let runKey = ""
  let lastRun: RunResult | null = null
  let prev = { x: world.player.x, y: world.player.y, angle: world.player.angle }
  const held = new Set<string>()
  let look = 0
  let weaponPick: 0 | 1 | 2 = 0
  let pointerFire = false

  let deadFor = 0
  let stepper: Stepper = makeStepper()
  function makeStepper() {
    return createStepper(dt => {
      prev = { x: world.player.x, y: world.player.y, angle: world.player.angle }
      const input = bot ? bot.input(world) : readInput(dt)
      step(world, input, dt)
      for (const e of world.events) sound.play(e)
      if (world.player.dead) deadFor += dt
      if (world.finished && mode === "play") endRun(true)
      else if (deadFor > 0.8 && mode === "play") endRun(false)
    })
  }

  function readInput(_dt: number): Input {
    const has = (k: string) => held.has(k)
    const input: Input = {
      ...NO_INPUT,
      forward: has("forward"), back: has("back"), turnLeft: has("turnLeft"), turnRight: has("turnRight"),
      strafeLeft: has("strafeLeft"), strafeRight: has("strafeRight"), fire: has("fire") || pointerFire, use: has("use"),
      weapon: weaponPick, look,
    }
    look = 0
    weaponPick = 0
    return input
  }

  function newRun() {
    world = createWorld(undefined, (Math.random() * 1e9) | 0)
    renderer = createRenderer(art, world.level, world.grid)
    prev = { x: world.player.x, y: world.player.y, angle: world.player.angle }
    stepper = makeStepper()
    deadFor = 0
    bot = null
    usedAutopilot = false
    runKey = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    save = { status: "idle" }
    held.clear()
    setMode("play")
  }

  function endRun(finished: boolean) {
    lastRun = {
      key: runKey,
      time: tenths(world.time),
      kills: world.kills,
      killsTotal: world.killsTotal,
      secrets: world.secrets,
      secretsTotal: world.secretsTotal,
      finished,
      autopilot: usedAutopilot,
    }
    setMode(finished ? "stats" : "dead")
    hooks.onRunEnd(lastRun)
  }

  function setMode(m: Mode) {
    mode = m
    modeSince = 0
    held.clear()
    pointerFire = false
  }

  // ---------- input

  function focus() {
    canvas.focus({ preventScroll: true })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const k = KEYS[e.code]
    if (k || OTHER_KEYS.has(e.code)) e.preventDefault()
    if (e.code === "KeyM") sound.toggle()
    if (e.code === "KeyF") showStats = !showStats
    if (e.code === "KeyP" && e.shiftKey && mode === "play") {
      bot = bot ? null : createAutopilot()
      if (bot) usedAutopilot = true
      return
    }
    if (e.code === "KeyR" && (mode === "stats" || mode === "dead") && save.status === "failed") hooks.onRetrySave()
    if (e.code === "Escape" && mode === "play") return setMode("paused")
    if ((e.code === "Enter" || e.code === "Space") && mode !== "play") return activate()
    if (!k || mode !== "play") return
    if (k === "w1") weaponPick = 1
    else if (k === "w2") weaponPick = 2
    else held.add(k)
  }
  const onKeyUp = (e: KeyboardEvent) => {
    const k = KEYS[e.code]
    if (k) {
      e.preventDefault()
      held.delete(k)
    }
  }

  function activate() {
    if (mode === "title") newRun()
    else if (mode === "paused") setMode("play")
    else if ((mode === "stats" || mode === "dead") && modeSince > 1) newRun()
  }

  let down: { x: number; y: number; dragging: boolean } | null = null
  const onPointerDown = (e: PointerEvent) => {
    focus()
    e.preventDefault()
    if (mode !== "play") {
      activate()
      return
    }
    canvas.setPointerCapture?.(e.pointerId)
    down = { x: e.clientX, y: e.clientY, dragging: false }
    if (e.button === 0) pointerFire = true
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!down || mode !== "play") return
    if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_THRESHOLD) {
      down.dragging = true
      pointerFire = false
    }
    if (down.dragging) look += e.movementX * LOOK_PER_PX
  }
  const onPointerUp = () => {
    down = null
    pointerFire = false
  }
  const pauseIfPlaying = () => {
    held.clear()
    pointerFire = false
    if (mode === "play") setMode("paused")
  }
  const onVisibility = () => document.hidden && pauseIfPlaying()
  const onContext = (e: Event) => e.preventDefault()

  canvas.tabIndex = 0
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)
  window.addEventListener("blur", pauseIfPlaying)
  canvas.addEventListener("blur", pauseIfPlaying)
  document.addEventListener("visibilitychange", onVisibility)
  canvas.addEventListener("pointerdown", onPointerDown)
  canvas.addEventListener("pointermove", onPointerMove)
  canvas.addEventListener("pointerup", onPointerUp)
  canvas.addEventListener("pointercancel", onPointerUp)
  canvas.addEventListener("contextmenu", onContext)

  // ---------- sizing

  let frame: Frame = { w: 1, h: 1, px: new Uint32Array(1) }
  let image: ImageData | null = null
  function resize() {
    const box = canvas.parentElement!.getBoundingClientRect()
    const { w, h } = internalSize(box.width, box.height)
    if (w === frame.w && h === frame.h) return
    canvas.width = w
    canvas.height = h
    image = ctx.createImageData(w, h)
    frame = { w, h, px: new Uint32Array(image.data.buffer) }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas.parentElement!)
  resize()

  // ---------- frame loop

  const times: number[] = []
  const costs: number[] = []
  let last = performance.now()
  let clock = 0
  let raf = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const elapsed = (now - last) / 1000
    last = now
    times.push(elapsed * 1000)
    if (times.length > 600) times.shift()
    clock += Math.min(elapsed, 0.25)
    modeSince += Math.min(elapsed, 0.25)
    if (!image) return
    const t0 = performance.now()
    render(elapsed)
    costs.push(performance.now() - t0)
    if (costs.length > 600) costs.shift()
    if (showStats) drawFrameStats()
    ctx.putImageData(image, 0, 0)
  }

  function render(elapsed: number) {
    if (mode === "title") {
      // A slow walk down the first corridor and back.
      const s = reducedMotion ? 0.3 : (Math.sin(clock * 0.12) + 1) / 2
      for (const a of attract.actors) a.anim += Math.min(elapsed, 0.1)
      const cam: Camera = { x: 5.5 + Math.sin(clock * 0.21) * (reducedMotion ? 0 : 0.35), y: 18.4 - s * 5.2, angle: -Math.PI / 2 + Math.sin(clock * 0.17) * (reducedMotion ? 0 : 0.22), bob: 0 }
      attractRenderer.draw(frame, attract, cam, clock, frame.h, { reducedMotion, weapon: false })
      drawTitle(frame, { time: clock, board, sound: sound.enabled(), reducedMotion, player })
      return
    }
    const viewH = frame.h - HUD_H
    let alpha = 1
    if (mode === "play") alpha = stepper.advance(elapsed)
    const p = world.player
    const bob = reducedMotion || p.dead ? 0 : Math.sin(p.bob * 2) * 1.6 * p.moving
    const cam: Camera = mode === "play"
      ? { x: prev.x + (p.x - prev.x) * alpha, y: prev.y + (p.y - prev.y) * alpha, angle: prev.angle + (p.angle - prev.angle) * alpha, bob: p.dead ? 8 : bob }
      : mode === "stats"
        ? { x: 30.5, y: 23.2, angle: -Math.PI / 2 - 0.25 + Math.sin(clock * 0.2) * (reducedMotion ? 0 : 0.08), bob: 0 }
        : { x: p.x, y: p.y, angle: p.angle, bob: p.dead ? 8 : 0 }
    const fullScreen = mode === "stats"
    renderer.draw(frame, world, cam, clock, fullScreen ? frame.h : viewH, { reducedMotion, weapon: !fullScreen })
    if (!fullScreen) {
      drawEffects(frame, world, viewH, reducedMotion)
      drawHud(frame, world, art, clock, reducedMotion)
      if (bot) drawText(frame, "AUTOPILOT", frame.w - textWidth("AUTOPILOT") - 6, 6, 0xffffaa78, 1, 0xff000000)
    }
    const run = lastRun ?? { time: world.time, kills: world.kills, killsTotal: world.killsTotal, secrets: world.secrets, secretsTotal: world.secretsTotal, autopilot: usedAutopilot }
    if (mode === "paused") drawPause(frame, { time: clock, reducedMotion, viewH })
    if (mode === "stats") drawStats(frame, { time: clock, since: modeSince, run, board, save, reducedMotion })
    if (mode === "dead") drawDeath(frame, { time: clock, since: modeSince, run, save, reducedMotion })
  }

  function drawFrameStats() {
    const sorted = [...times].sort((a, b) => a - b)
    const q = (k: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * k))] ?? 0
    const cost = [...costs].sort((a, b) => a - b)
    const lines = [
      `${frame.w}X${frame.h}  ${times.length} FRAMES`,
      `MEDIAN ${q(0.5).toFixed(1)} MS  P95 ${q(0.95).toFixed(1)}  WORST ${(sorted[sorted.length - 1] ?? 0).toFixed(1)}`,
      `DRAW ${(cost[Math.floor(cost.length / 2)] ?? 0).toFixed(2)} MS MEDIAN`,
    ]
    lines.forEach((l, i) => {
      for (let y = 0; y < 9; y++) frame.px.fill(0xff000000, (16 + i * 9 + y) * frame.w + 4, (16 + i * 9 + y) * frame.w + 8 + textWidth(l))
      drawText(frame, l, 6, 17 + i * 9, 0xff78ffaa)
    })
  }

  raf = requestAnimationFrame(loop)

  // Read-only state for automated browser checks. Nothing here can change the game.
  ;(window as unknown as { __backlog?: unknown }).__backlog = {
    mode: () => mode,
    size: () => [frame.w, frame.h],
    run: () => (lastRun ? { ...lastRun } : null),
    player: () => ({ x: world.player.x, y: world.player.y, hp: world.player.hp, time: world.time }),
    frames: () => {
      const s = [...times].sort((a, b) => a - b)
      return { n: s.length, median: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)], worst: s[s.length - 1], draw: [...costs].sort((a, b) => a - b)[Math.floor(costs.length / 2)] }
    },
  }

  return {
    setBoard(b) {
      board = b
    },
    setSave(s) {
      save = s
    },
    setPlayer(name) {
      player = name
    },
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      reduced?.removeEventListener?.("change", onReduced)
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", pauseIfPlaying)
      canvas.removeEventListener("blur", pauseIfPlaying)
      document.removeEventListener("visibilitychange", onVisibility)
      canvas.removeEventListener("pointerdown", onPointerDown)
      canvas.removeEventListener("pointermove", onPointerMove)
      canvas.removeEventListener("pointerup", onPointerUp)
      canvas.removeEventListener("pointercancel", onPointerUp)
      canvas.removeEventListener("contextmenu", onContext)
    },
  }
}
