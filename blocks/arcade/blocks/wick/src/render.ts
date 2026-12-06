// Draws a Game onto a canvas. Sea-green twilight, paper lanterns, oxblood chimneys.
// Scenery is painted once per size onto offscreen strips, then only moved.

import { BIRD_RADIUS, type Game, GATE_WIDTH, type Gate, GROUND_Y, seededRandom, WORLD_HEIGHT } from "./game"

const INK = "#0c2129"
const AMBER = "#ffb638"
const TAU = Math.PI * 2

type Strip = { image: HTMLCanvasElement; width: number; speed: number }
type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }

export type Painter = {
  resize(cssWidth: number, cssHeight: number): void
  draw(game: Game, frame: number): void
  /** Embers where a gate was lit or the bird hit something. */
  burst(game: Game, count: number, power: number): void
  clear(): void
}

export function createPainter(canvas: HTMLCanvasElement, calm: () => boolean): Painter {
  const ctx = canvas.getContext("2d", { alpha: false })!
  let scale = 1
  let width = 800
  let sky: HTMLCanvasElement | null = null
  let strips: Strip[] = []
  let sparks: Spark[] = []

  const offscreen = (w: number, paint: (c: CanvasRenderingContext2D) => void) => {
    const image = document.createElement("canvas")
    image.width = Math.ceil(w * scale)
    image.height = Math.ceil(WORLD_HEIGHT * scale)
    const c = image.getContext("2d")!
    c.scale(scale, scale)
    paint(c)
    return image
  }

  function resize(cssWidth: number, cssHeight: number) {
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(cssWidth * ratio)
    canvas.height = Math.round(cssHeight * ratio)
    scale = canvas.height / WORLD_HEIGHT
    width = canvas.width / scale
    sky = offscreen(width, c => paintSky(c, width))
    strips = [
      { width: 1200, speed: 0.08, image: offscreen(1200, c => paintHills(c, 1200)) },
      { width: 1000, speed: 0.22, image: offscreen(1000, c => paintTown(c, 1000, 21, 372, "#4f8d83", "#e6d79b", 0.55)) },
      { width: 1400, speed: 0.45, image: offscreen(1400, c => paintTown(c, 1400, 8, 414, "#2c6264", "#ffd27a", 0.8)) },
      { width: 840, speed: 1, image: offscreen(840, c => paintRoofs(c, 840)) },
    ]
  }

  function drawStrip(strip: Strip, offset: number) {
    const start = -((((offset * strip.speed) % strip.width) + strip.width) % strip.width)
    for (let x = start; x < width; x += strip.width) {
      ctx.drawImage(strip.image, x, 0, strip.width, WORLD_HEIGHT)
    }
  }

  function burst(game: Game, count: number, power: number) {
    if (calm()) return
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU
      const speed = power * (0.3 + Math.random() * 0.7)
      sparks.push({
        x: game.birdX + game.distance,
        y: game.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        age: 0,
        life: 0.45 + Math.random() * 0.5,
        size: 1.5 + Math.random() * 2.5,
      })
    }
  }

  function draw(game: Game, frame: number) {
    if (!sky) return
    const mix = game.paused ? 1 : Math.min(1, game.leftover * 120)
    const distance = game.previousDistance + (game.distance - game.previousDistance) * mix
    const y = game.previousY + (game.y - game.previousY) * mix

    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.drawImage(sky, 0, 0, width, WORLD_HEIGHT)
    const far = calm() ? 0 : distance
    for (const strip of strips.slice(0, 3)) drawStrip(strip, far)

    // The course fades in as the first flight begins, so the title has the sky to itself.
    ctx.globalAlpha = Math.min(1, distance / 50)
    for (const gate of game.phase === "ready" ? [] : game.gates) {
      const x = gate.x - distance
      if (x > width + 160 || x < -GATE_WIDTH - 160) continue
      drawGate(ctx, x, gate, game.time, calm())
    }
    ctx.globalAlpha = 1
    drawStrip(strips[3], distance)

    ctx.fillStyle = AMBER
    for (const spark of sparks) {
      spark.age += frame
      spark.vy += 260 * frame
      spark.x += spark.vx * frame
      spark.y += spark.vy * frame
      ctx.globalAlpha = Math.max(0, 1 - spark.age / spark.life)
      ctx.beginPath()
      ctx.arc(spark.x - distance, spark.y, spark.size, 0, TAU)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    sparks = sparks.filter(s => s.age < s.life)

    drawBird(ctx, game.birdX, y, game)
  }

  return {
    resize,
    draw,
    burst,
    clear: () => {
      sparks = []
    },
  }
}

function paintSky(c: CanvasRenderingContext2D, w: number) {
  const g = c.createLinearGradient(0, 0, 0, WORLD_HEIGHT)
  g.addColorStop(0, "#123c48")
  g.addColorStop(0.38, "#2f7477")
  g.addColorStop(0.68, "#8dba9d")
  g.addColorStop(0.9, "#f0dfa6")
  c.fillStyle = g
  c.fillRect(0, 0, w, WORLD_HEIGHT)
  const random = seededRandom(4)
  for (let i = 0; i < 46; i++) {
    c.globalAlpha = 0.25 + random() * 0.55
    c.fillStyle = "#f7edc9"
    c.beginPath()
    c.arc(random() * w, random() * 170, 0.7 + random() * 0.9, 0, TAU)
    c.fill()
  }
  c.globalAlpha = 1
  // A thin moon: a disc with a second disc left out of it.
  const mx = w * 0.82
  c.save()
  c.beginPath()
  c.rect(mx - 60, 10, 130, 140)
  c.arc(mx + 13, 70, 27, 0, TAU, true)
  c.clip("evenodd")
  c.fillStyle = "#f7edc9"
  c.beginPath()
  c.arc(mx, 78, 30, 0, TAU)
  c.fill()
  c.restore()
}

function paintHills(c: CanvasRenderingContext2D, w: number) {
  c.fillStyle = "#79ab97"
  c.beginPath()
  c.moveTo(0, WORLD_HEIGHT)
  for (let x = 0; x <= w; x += 6) {
    const a = (x / w) * TAU
    c.lineTo(x, 318 + Math.sin(a * 2) * 22 + Math.sin(a * 5 + 1) * 9)
  }
  c.lineTo(w, WORLD_HEIGHT)
  c.fill()
}

function paintTown(
  c: CanvasRenderingContext2D,
  w: number,
  seed: number,
  base: number,
  wall: string,
  light: string,
  litShare: number,
) {
  const random = seededRandom(seed)
  let x = 0
  while (x < w - 1) {
    const houseWidth = Math.min(w - x, 46 + random() * 52)
    const top = base - 30 - random() * 46
    c.fillStyle = wall
    c.fillRect(x, top, houseWidth + 0.6, WORLD_HEIGHT - top)
    if (houseWidth > 40) {
      c.beginPath()
      c.moveTo(x, top + 0.5)
      c.lineTo(x + houseWidth / 2, top - 18 - random() * 20)
      c.lineTo(x + houseWidth, top + 0.5)
      c.fill()
      c.fillStyle = light
      c.globalAlpha = 0.75
      for (let wx = x + 11; wx < x + houseWidth - 13; wx += 18) {
        if (random() < litShare) c.fillRect(wx, top + 12, 6, 9)
      }
      c.globalAlpha = 1
    }
    x += houseWidth
  }
}

function paintRoofs(c: CanvasRenderingContext2D, w: number) {
  c.fillStyle = INK
  c.fillRect(0, GROUND_Y, w, WORLD_HEIGHT - GROUND_Y)
  c.fillStyle = "#1c4650"
  c.fillRect(0, GROUND_Y, w, 4)
  c.strokeStyle = "#1a3d47"
  c.lineWidth = 2
  for (let row = 0; row < 2; row++) {
    for (let x = row * 12; x < w + 24; x += 24) {
      c.beginPath()
      c.arc(x, GROUND_Y + 6 + row * 13, 12, 0, Math.PI)
      c.stroke()
    }
  }
}

function drawGate(c: CanvasRenderingContext2D, x: number, gate: Gate, time: number, calm: boolean) {
  const age = gate.lit ? time - gate.litAt : 0
  const warmth = gate.lit ? (calm ? 1 : Math.min(1, age / 0.18)) : 0
  const centre = x + GATE_WIDTH / 2

  if (warmth > 0) {
    const radius = 118 + (calm ? 0 : Math.max(0, 1 - age / 0.5) * 34)
    const glowY = gate.gapTop - 34
    const glow = c.createRadialGradient(centre, glowY, 6, centre, glowY, radius)
    glow.addColorStop(0, `rgba(255,190,70,${0.62 * warmth})`)
    glow.addColorStop(1, "rgba(255,190,70,0)")
    c.fillStyle = glow
    c.fillRect(centre - radius, glowY - radius, radius * 2, radius * 2)
  }

  // Lanterns hang from above the sky, the lowest one ending exactly at the gap.
  const tall = 50
  for (let bottom = gate.gapTop, i = 0; bottom > 0; bottom -= tall, i++) {
    drawLantern(c, x, bottom - tall, tall, warmth, (gate.index + i) % 2 === 0)
  }
  drawChimney(c, x, gate.gapBottom, warmth)
}

function drawLantern(c: CanvasRenderingContext2D, x: number, y: number, h: number, warmth: number, red: boolean) {
  const w = GATE_WIDTH
  const body = new Path2D()
  body.roundRect(x, y + 4, w, h - 8, 17)
  c.fillStyle = "#1d4a56"
  c.fill(body)
  if (warmth > 0) {
    c.globalAlpha = warmth
    c.fillStyle = red ? "#f2643a" : AMBER
    c.fill(body)
    c.globalAlpha = warmth * 0.75
    c.fillStyle = red ? "#ffb069" : "#fff0b5"
    c.beginPath()
    c.ellipse(x + w / 2, y + h / 2, w * 0.27, h * 0.27, 0, 0, TAU)
    c.fill()
    c.globalAlpha = 1
  }
  c.strokeStyle = warmth > 0.5 ? "rgba(120,40,15,.5)" : "#3f7c84"
  c.lineWidth = 1.6
  for (const bend of [-0.3, 0, 0.3]) {
    c.beginPath()
    c.moveTo(x + w / 2 + bend * w * 0.7, y + 6)
    c.quadraticCurveTo(x + w / 2 + bend * w * 1.7, y + h / 2, x + w / 2 + bend * w * 0.7, y + h - 6)
    c.stroke()
  }
  c.strokeStyle = INK
  c.lineWidth = 2.5
  c.stroke(body)
  c.fillStyle = INK
  c.fillRect(x + 15, y, w - 30, 7)
  c.fillRect(x + 15, y + h - 7, w - 30, 7)
}

function drawChimney(c: CanvasRenderingContext2D, x: number, top: number, warmth: number) {
  const w = GATE_WIDTH
  c.fillStyle = "#7c3430"
  c.fillRect(x + 3, top, w - 6, GROUND_Y - top + 2)
  c.fillStyle = "#64272a"
  c.fillRect(x + w - 17, top, 14, GROUND_Y - top + 2)
  c.strokeStyle = "#a25145"
  c.lineWidth = 1.5
  c.beginPath()
  for (let y = top + 26, row = 0; y < GROUND_Y; y += 13, row++) {
    c.moveTo(x + 4, y)
    c.lineTo(x + w - 4, y)
    for (let bx = x + (row % 2 ? 14 : 24); bx < x + w - 5; bx += 20) {
      c.moveTo(bx, y)
      c.lineTo(bx, Math.min(GROUND_Y, y + 13))
    }
  }
  c.stroke()
  c.strokeStyle = INK
  c.lineWidth = 2.5
  c.strokeRect(x + 3, top + 1, w - 6, GROUND_Y - top + 6)
  c.fillStyle = warmth > 0.5 ? "#f6c98a" : "#c9a888"
  c.beginPath()
  c.roundRect(x, top, w, 15, 4)
  c.fill()
  c.stroke()
}

function drawBird(c: CanvasRenderingContext2D, x: number, y: number, game: Game) {
  const hurt = game.phase === "falling" || game.phase === "over"
  const tilt =
    game.phase === "ready" ? 0 : game.phase === "over" ? 0.5 : Math.max(-0.42, Math.min(0.95, game.velocity / 620))
  // The wing beats hardest just after a flap and rests while gliding.
  const beat =
    game.phase === "ready" ? Math.sin(game.time * 11) * 0.5 : hurt ? 0.7 : Math.max(-1, Math.min(1, -game.velocity / 300))
  const r = BIRD_RADIUS

  c.save()
  c.translate(x, y)
  const halo = c.createRadialGradient(0, 0, 4, 0, 0, 46)
  halo.addColorStop(0, "rgba(255,214,120,.5)")
  halo.addColorStop(1, "rgba(255,214,120,0)")
  c.fillStyle = halo
  c.fillRect(-46, -46, 92, 92)
  c.rotate(tilt)
  c.lineJoin = "round"
  c.lineCap = "round"
  c.strokeStyle = INK
  c.lineWidth = 2.5

  // Tail, upturned like a wren's, with an ember at the tip.
  c.fillStyle = "#b5361d"
  c.beginPath()
  c.moveTo(-r + 3, 2)
  c.lineTo(-r - 13, -13)
  c.lineTo(-r - 7, -16)
  c.lineTo(-r + 7, -7)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = AMBER
  c.beginPath()
  c.arc(-r - 11, -16, 4.6, 0, TAU)
  c.fill()
  c.stroke()

  // Body, then a cream front.
  const body = new Path2D()
  body.ellipse(0, 0, r + 4, r + 1.5, 0, 0, TAU)
  c.fillStyle = "#e84c2b"
  c.fill(body)
  c.save()
  c.clip(body)
  c.fillStyle = "#fff1d2"
  c.beginPath()
  c.ellipse(6, 9, 12, 9.5, -0.3, 0, TAU)
  c.fill()
  c.restore()
  c.stroke(body)

  // Beak and eye.
  c.fillStyle = AMBER
  c.beginPath()
  c.moveTo(r + 1.5, -5)
  c.lineTo(r + 12, -1.5)
  c.lineTo(r + 2, 2.5)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = "#fff8e6"
  c.beginPath()
  c.arc(7.5, -4.5, 4.4, 0, TAU)
  c.fill()
  c.fillStyle = INK
  if (hurt) {
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(5, -7)
    c.lineTo(10, -2)
    c.moveTo(10, -7)
    c.lineTo(5, -2)
    c.stroke()
    c.lineWidth = 2.5
  } else {
    c.beginPath()
    c.arc(8.7, -4.3, 2.3, 0, TAU)
    c.fill()
  }

  // Wing.
  c.translate(-3, 0)
  c.rotate(-0.15 + beat * 0.75)
  c.fillStyle = "#b5361d"
  c.beginPath()
  c.moveTo(3, -2)
  c.quadraticCurveTo(-7, -9, -17, -2)
  c.quadraticCurveTo(-9, 8, 3, 5)
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}
