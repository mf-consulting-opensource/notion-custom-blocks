// HUD and the full-screen moments (title, pause, death, stats), drawn into the frame with the bitmap font.

import { type Art, rgb, type Tex } from "./art.ts"
import { drawText, drawTextCentered, glyphMask, textWidth } from "./font.ts"
import { fontSafe, formatTime, ordinal, ratio } from "./format.ts"
import type { Frame } from "./render.ts"
import { blend } from "./render.ts"
import type { World } from "./world.ts"

export type BoardRow = { rank: number; name: string; time: number; you?: boolean }
export type Board =
  | { status: "loading" }
  | { status: "error"; reason: string }
  | { status: "ready"; rows: BoardRow[]; total: number }

export type SaveState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved"; place?: { rank: number; of: number } }
  | { status: "failed"; reason: string }

export const HUD_H = 30

const C = {
  ink: rgb(14, 14, 18),
  panel: rgb(30, 32, 38),
  panelHi: rgb(78, 82, 92),
  panelLo: rgb(14, 15, 18),
  label: rgb(150, 140, 112),
  text: rgb(238, 232, 214),
  dim: rgb(140, 140, 150),
  manila: rgb(232, 196, 120),
  amber: rgb(255, 184, 60),
  red: rgb(232, 64, 52),
  green: rgb(110, 236, 150),
  shadow: rgb(0, 0, 0),
  blue: rgb(120, 170, 255),
}

function rect(f: Frame, x: number, y: number, w: number, h: number, c: number) {
  const x0 = Math.max(0, Math.round(x))
  const y0 = Math.max(0, Math.round(y))
  const x1 = Math.min(f.w, Math.round(x + w))
  const y1 = Math.min(f.h, Math.round(y + h))
  for (let yy = y0; yy < y1; yy++) f.px.fill(c, yy * f.w + x0, yy * f.w + x1)
}

function darken(f: Frame, x: number, y: number, w: number, h: number, k: number) {
  for (let yy = Math.max(0, y); yy < Math.min(f.h, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(f.w, x + w); xx++) {
    const i = yy * f.w + xx
    const c = f.px[i]
    f.px[i] = (0xff000000 | (((((c >>> 16) & 255) * k) | 0) << 16) | (((((c >>> 8) & 255) * k) | 0) << 8) | (((c & 255) * k) | 0)) >>> 0
  }
}

/** Darkens towards the edges, for a moodier full-screen moment. */
function vignette(f: Frame, strength: number, h = f.h) {
  const cx = f.w / 2
  const cy = h / 2
  for (let y = 0; y < h; y++) for (let x = 0; x < f.w; x++) {
    const d = ((x - cx) / cx) ** 2 + ((y - cy) / cy) ** 2
    const k = 1 - Math.min(1, d * 0.5) * strength
    const i = y * f.w + x
    const c = f.px[i]
    f.px[i] = (0xff000000 | (((((c >>> 16) & 255) * k) | 0) << 16) | (((((c >>> 8) & 255) * k) | 0) << 8) | (((c & 255) * k) | 0)) >>> 0
  }
}

function bevel(f: Frame, x: number, y: number, w: number, h: number) {
  rect(f, x, y, w, h, C.panelLo)
  rect(f, x + 1, y + 1, w - 2, h - 2, rgb(22, 24, 28))
  rect(f, x, y + h - 1, w, 1, C.panelHi)
  rect(f, x + w - 1, y, 1, h, C.panelHi)
}

function blit(f: Frame, t: Tex, x: number, y: number, scale: number, grey = false) {
  const w = Math.round(t.w * scale)
  const h = Math.round(t.h * scale)
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const c = t.px[Math.floor(yy / scale) * t.w + Math.floor(xx / scale)]
    if (!c) continue
    const px = Math.round(x) + xx
    const py = Math.round(y) + yy
    if (px < 0 || py < 0 || px >= f.w || py >= f.h) continue
    if (grey) {
      const l = ((c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255)) / 3
      f.px[py * f.w + px] = rgb(l * 0.35, l * 0.35, l * 0.4)
    } else f.px[py * f.w + px] = (c | 0xff000000) >>> 0
  }
}

// ---------------------------------------------------------------- HUD

export function drawHud(f: Frame, world: World, art: Art, time: number, reducedMotion: boolean) {
  const p = world.player
  const y0 = f.h - HUD_H
  rect(f, 0, y0, f.w, HUD_H, C.panel)
  rect(f, 0, y0, f.w, 1, C.panelHi)
  rect(f, 0, y0 + 1, f.w, 1, rgb(54, 58, 66))
  // Scale the sections to the width.
  const gap = 4
  const sections = [
    { w: 66, draw: (x: number) => {
      drawText(f, "HEALTH", x + 4, y0 + 4, C.label)
      const low = p.hp < 30
      const col = low ? (reducedMotion || Math.floor(time * 3) % 2 ? C.red : rgb(140, 30, 30)) : p.hp < 60 ? C.amber : p.hp > 100 ? C.green : C.text
      drawText(f, `${Math.ceil(p.hp)}`, x + 4, y0 + 13, col, 2, C.shadow)
      drawText(f, "%", x + 4 + textWidth(`${Math.ceil(p.hp)}`, 2) + 2, y0 + 20, C.dim)
    } },
    { w: 66, draw: (x: number) => {
      drawText(f, "STAPLES", x + 4, y0 + 4, C.label)
      drawText(f, `${p.staples}`, x + 4, y0 + 13, p.staples === 0 ? C.red : C.text, 2, C.shadow)
    } },
    { w: 86, draw: (x: number) => {
      drawText(f, "1 STAPLER", x + 7, y0 + 6, p.weapon === "stapler" ? C.manila : C.dim)
      drawText(f, "2 PUNCH", x + 7, y0 + 17, p.weapon === "punch" ? C.manila : p.hasPunch ? C.dim : rgb(70, 70, 78))
      rect(f, x + 3, p.weapon === "stapler" ? y0 + 6 : y0 + 17, 2, 7, C.manila)
    } },
    { w: 34, draw: (x: number) => {
      blit(f, art.sprites.keycard, x + 1, y0 - 12, 0.52, !p.hasKey)
    } },
    { w: 70, draw: (x: number) => {
      drawText(f, "TIME", x + 4, y0 + 4, C.label)
      drawText(f, formatTime(world.time), x + 4, y0 + 15, C.text, 1, C.shadow)
      drawText(f, `${ratio(world.kills, world.killsTotal)}`, x + 44, y0 + 4, C.dim)
    } },
  ]
  const total = sections.reduce((s, x) => s + x.w, 0) + gap * (sections.length - 1)
  let x = Math.max(2, Math.floor((f.w - total) / 2))
  for (const s of sections) {
    bevel(f, x, y0 + 2, s.w, HUD_H - 4)
    s.draw(x)
    x += s.w + gap
  }
  // Floor badge at the very left when there is room.
  if (f.w > total + 60) {
    bevel(f, 4, y0 + 2, 26, HUD_H - 4)
    drawText(f, "B7", 10, y0 + 10, C.manila, 1, C.shadow)
  }
}

/** Screen flashes for damage and pickups, the pickup line, and a small aim dot. */
export function drawEffects(f: Frame, world: World, viewH: number, reducedMotion: boolean) {
  const p = world.player
  if (p.hurt > 0) tintView(f, viewH, rgb(200, 20, 20), Math.min(0.5, p.hurt * (reducedMotion ? 0.18 : 0.42)))
  if (p.glow > 0) tintView(f, viewH, rgb(255, 220, 120), p.glow * (reducedMotion ? 0.06 : 0.16))
  if (!p.dead) {
    const cx = Math.floor(f.w / 2)
    const cy = Math.floor(viewH / 2)
    f.px[cy * f.w + cx] = blend(f.px[cy * f.w + cx], 0xffffffff, 0.65)
    for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) f.px[(cy + dy) * f.w + cx + dx] = blend(f.px[(cy + dy) * f.w + cx + dx], 0xffffffff, 0.35)
  }
  if (world.message) drawText(f, world.message.text, 6, 6, C.text, 1, C.shadow)
}

function tintView(f: Frame, viewH: number, c: number, t: number) {
  for (let i = 0; i < viewH * f.w; i++) f.px[i] = blend(f.px[i], c, t)
}

// ---------------------------------------------------------------- shared bits

function logo(f: Frame, cx: number, y: number, scale: number) {
  const text = "BACKLOG"
  const m = glyphMask(text, scale)
  const x0 = Math.round(cx - m.w / 2)
  const depth = Math.max(2, Math.round(scale * 0.9))
  const at = (x: number, y2: number) => x >= 0 && y2 >= 0 && x < m.w && y2 < m.h && m.on[y2 * m.w + x] === 1
  // Outline + extrusion.
  for (let d = depth + 1; d >= 0; d--) {
    for (let yy = -1; yy <= m.h; yy++) for (let xx = -1; xx <= m.w; xx++) {
      const covered = at(xx, yy) || at(xx - 1, yy) || at(xx + 1, yy) || at(xx, yy - 1) || at(xx, yy + 1)
      if (!covered) continue
      const px = x0 + xx + d
      const py = y + yy + d
      if (px < 0 || py < 0 || px >= f.w || py >= f.h) continue
      f.px[py * f.w + px] = d === depth + 1 || !at(xx, yy) ? C.ink : rgb(120 - d * 8, 26, 30)
    }
  }
  // Face: manila to orange, with a light top edge on every stroke.
  for (let yy = 0; yy < m.h; yy++) for (let xx = 0; xx < m.w; xx++) {
    if (!at(xx, yy)) continue
    const t = yy / m.h
    let c = rgb(255 - t * 24, 228 - t * 110, 156 - t * 116)
    if (!at(xx, yy - 1)) c = rgb(255, 246, 214)
    else if (!at(xx, yy + 1)) c = rgb(196, 86, 36)
    f.px[(y + yy) * f.w + x0 + xx] = c
  }
}

function boardLines(f: Frame, board: Board, x: number, y: number, w: number, maxRows: number, title = "BEST TIMES") {
  drawText(f, title, x, y, C.manila, 1, C.shadow)
  const tag = ["FROM NOTION", "NOTION"].find(t => textWidth(title) + textWidth(t) + 8 <= w)
  if (tag) drawText(f, tag, x + w - textWidth(tag), y, C.dim)
  rect(f, x, y + 9, w, 1, rgb(90, 84, 70))
  let yy = y + 13
  if (board.status === "loading") {
    drawText(f, "LOADING...", x, yy, C.dim)
    return
  }
  if (board.status === "error") {
    for (const line of wrap(fontSafe(board.reason, 80), w)) {
      drawText(f, line, x, yy, C.amber)
      yy += 9
    }
    return
  }
  if (board.rows.length === 0) {
    drawText(f, "NO FINISHED RUNS YET.", x, yy, C.dim)
    drawText(f, "BE THE FIRST.", x, yy + 9, C.dim)
    return
  }
  board.rows.slice(0, maxRows).forEach(row => {
    const col = row.you ? C.green : C.text
    if (row.you) rect(f, x - 2, yy - 2, w + 4, 11, rgb(24, 60, 40))
    drawText(f, `${row.rank}`, x, yy, row.you ? C.green : C.label)
    const t = formatTime(row.time)
    let name = fontSafe(row.name, 16)
    while (name.length > 2 && textWidth(name) > w - 14 - textWidth(t) - 6) name = `${name.slice(0, -2)}.`
    drawText(f, name, x + 14, yy, col)
    drawText(f, t, x + w - textWidth(t), yy, col)
    yy += 10
  })
}

function wrap(text: string, w: number): string[] {
  const out: string[] = []
  let line = ""
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word
    if (textWidth(next) > w && line) {
      out.push(line)
      line = word
    } else line = next
  }
  if (line) out.push(line)
  return out
}

function blink(time: number, reducedMotion: boolean) {
  return reducedMotion || Math.floor(time * 1.6) % 2 === 0
}

// ---------------------------------------------------------------- screens

export function drawTitle(f: Frame, opts: { time: number; board: Board; sound: boolean; reducedMotion: boolean; player: string }) {
  darken(f, 0, 0, f.w, f.h, 0.5)
  vignette(f, 0.9)
  const wide = f.w >= 300
  const scale = Math.max(3, Math.min(7, Math.floor((f.w * (wide ? 0.5 : 0.62)) / 41)))
  const logoX = wide ? Math.round(f.w * 0.3) : Math.round(f.w / 2)
  const logoY = wide ? 26 : 20
  logo(f, logoX, logoY, scale)
  const under = logoY + 7 * scale + 8
  drawTextCentered(f, "A DESCENT INTO THE BACKLOG", logoX, under, C.dim)
  // The stamp.
  const stamp = "YES, IT RUNS."
  const sw = textWidth(stamp, 2) + 12
  const sx = Math.round(logoX - sw / 2)
  const sy = under + 14
  rect(f, sx, sy, sw, 22, C.red)
  rect(f, sx + 2, sy + 2, sw - 4, 18, rgb(30, 10, 12))
  drawText(f, stamp, sx + 6, sy + 4, rgb(255, 98, 80), 2)
  // Board.
  const bw = wide ? Math.min(170, Math.round(f.w * 0.38)) : Math.round(f.w * 0.8)
  const bx = wide ? Math.round(f.w * 0.62 - 6) : Math.round((f.w - bw) / 2)
  const by = wide ? 30 : sy + 32
  rect(f, bx - 6, by - 6, bw + 12, wide ? 82 : 62, rgb(12, 12, 16))
  rect(f, bx - 6, by - 6, bw + 12, 1, rgb(70, 66, 56))
  boardLines(f, opts.board, bx, by, bw, wide ? 6 : 4)
  // Call to action.
  const cta = "CLICK TO PLAY"
  const cy = f.h - 40
  if (blink(opts.time, opts.reducedMotion)) drawTextCentered(f, cta, f.w / 2, cy, C.text, 2, C.shadow)
  const controls = ["W/S MOVE  ARROWS TURN  A/D STRAFE  SPACE FIRE  E USE  DRAG TO LOOK", "WASD MOVE  ARROWS TURN  SPACE FIRE  E USE  DRAG", "WASD/ARROWS  SPACE FIRE  E USE"].find(c => textWidth(c) <= f.w - 12)!
  drawTextCentered(f, controls, f.w / 2, f.h - 18, C.dim)
  drawText(f, opts.sound ? "SOUND ON (M)" : "SOUND OFF (M)", f.w - textWidth(opts.sound ? "SOUND ON (M)" : "SOUND OFF (M)") - 6, 6, C.dim)
  drawText(f, `PLAYER: ${fontSafe(opts.player, 16)}`, 6, 6, C.dim)
}

export function drawPause(f: Frame, opts: { time: number; reducedMotion: boolean; viewH: number }) {
  darken(f, 0, 0, f.w, opts.viewH, 0.45)
  drawTextCentered(f, "PAUSED", f.w / 2, opts.viewH / 2 - 24, C.text, 3, C.shadow)
  if (blink(opts.time, opts.reducedMotion)) drawTextCentered(f, "CLICK TO CONTINUE", f.w / 2, opts.viewH / 2 + 4, C.manila, 1, C.shadow)
  const keys = ["W/S MOVE  ARROWS TURN  A/D STRAFE  SPACE FIRE  E USE  1/2 WEAPON", "WASD/ARROWS  SPACE FIRE  E USE  1/2"].find(c => textWidth(c) <= f.w - 12)!
  drawTextCentered(f, keys, f.w / 2, opts.viewH / 2 + 22, C.dim)
}

type RunStats = { time: number; kills: number; killsTotal: number; secrets: number; secretsTotal: number; autopilot: boolean }

function saveLine(save: SaveState, finished: boolean): { text: string; color: number } {
  switch (save.status) {
    case "idle":
      return { text: "", color: C.dim }
    case "saving":
      return { text: "SAVING TO NOTION...", color: C.dim }
    case "saved":
      return { text: finished ? "SAVED TO NOTION" : "SAVED TO NOTION AS NOT FINISHED", color: C.green }
    case "failed":
      return { text: `NOT SAVED: ${fontSafe(save.reason, 60)}  (R) RETRY`, color: C.amber }
  }
}

export function drawStats(f: Frame, opts: { time: number; since: number; run: RunStats; board: Board; save: SaveState; reducedMotion: boolean }) {
  darken(f, 0, 0, f.w, f.h, 0.3)
  vignette(f, 0.7)
  const { run } = opts
  const reveal = opts.reducedMotion ? 1 : Math.min(1, opts.since / 1.4)
  const wide = f.w >= 300
  const colX = wide ? Math.round(f.w * 0.28) : Math.round(f.w / 2)
  drawTextCentered(f, "INBOX ZERO", colX, 18, C.green, wide ? 3 : 2, C.shadow)
  drawTextCentered(f, "SUB-BASEMENT B7 CLEARED", colX, wide ? 44 : 36, C.dim)
  const rows: [string, string][] = [
    ["TIME", formatTime(run.time * reveal)],
    ["KILLS", ratio(Math.round(run.kills * reveal), run.killsTotal)],
    ["SECRETS", ratio(Math.round(run.secrets * reveal), run.secretsTotal)],
  ]
  let y = wide ? 62 : 52
  const lx = colX - 60
  for (const [k, v] of rows) {
    drawText(f, k, lx, y, C.label, 1, C.shadow)
    drawText(f, v, lx + 120 - textWidth(v, 2), y - 4, C.text, 2, C.shadow)
    y += 20
  }
  const s = saveLine(opts.save, true)
  if (run.autopilot) drawTextCentered(f, "AUTOPILOT RUN: KEPT OFF THE BOARD", colX, y + 2, C.blue, 1, C.shadow)
  drawTextCentered(f, s.text, colX, y + (run.autopilot ? 13 : 4), s.color, 1, C.shadow)
  if (opts.save.status === "saved" && opts.save.place) drawTextCentered(f, `YOUR PLACE: ${ordinal(opts.save.place.rank)} OF ${opts.save.place.of}`, colX, y + 15, C.manila, 1, C.shadow)
  if (wide) {
    const bw = Math.min(170, Math.round(f.w * 0.37))
    const bx = Math.round(f.w * 0.61)
    rect(f, bx - 6, 20, bw + 12, 84, rgb(12, 12, 16))
    boardLines(f, opts.board, bx, 26, bw, 6)
  }
  if (opts.since > 1.2 && blink(opts.time, opts.reducedMotion)) drawTextCentered(f, "CLICK TO PLAY AGAIN", f.w / 2, f.h - 22, C.text, 1, C.shadow)
}

export function drawDeath(f: Frame, opts: { time: number; since: number; run: RunStats; save: SaveState; reducedMotion: boolean }) {
  for (let i = 0; i < f.px.length; i++) f.px[i] = blend(f.px[i], rgb(70, 0, 0), 0.45)
  vignette(f, 0.8)
  drawTextCentered(f, "BURIED IN THE BACKLOG", f.w / 2, f.h / 2 - 40, C.red, f.w >= 330 ? 2 : 1, C.shadow)
  drawTextCentered(f, `${formatTime(opts.run.time)}   KILLS ${ratio(opts.run.kills, opts.run.killsTotal)}   SECRETS ${ratio(opts.run.secrets, opts.run.secretsTotal)}`, f.w / 2, f.h / 2 - 14, C.text, 1, C.shadow)
  const s = saveLine(opts.save, false)
  drawTextCentered(f, s.text, f.w / 2, f.h / 2, s.color, 1, C.shadow)
  if (opts.since > 1 && blink(opts.time, opts.reducedMotion)) drawTextCentered(f, "CLICK TO TRY AGAIN", f.w / 2, f.h / 2 + 24, C.text, 1, C.shadow)
}
