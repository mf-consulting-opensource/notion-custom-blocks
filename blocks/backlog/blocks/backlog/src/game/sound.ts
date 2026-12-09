// Every sound is synthesised with WebAudio. Off by default; the context is created on the first "on".

import type { GameEvent } from "./world.ts"

export type Sound = { enabled(): boolean; toggle(): boolean; play(e: GameEvent): void }

export function createSound(): Sound {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let on = false
  let noise: AudioBuffer | null = null

  function ensure() {
    if (ctx) return
    try {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.gain.value = 0.32
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    } catch {
      ctx = null
    }
  }

  function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    if (!ctx || !master) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  function hiss(freq: number, q: number, dur: number, vol: number, delay = 0, sweepTo?: number) {
    if (!ctx || !master || !noise) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = "bandpass"
    f.frequency.setValueAtTime(freq, t)
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur)
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(master)
    src.start(t, Math.random() * 0.5)
    src.stop(t + dur + 0.02)
  }

  return {
    enabled: () => on,
    toggle() {
      on = !on
      if (on) {
        ensure()
        void ctx?.resume()
      }
      return on
    },
    play(e) {
      if (!on || !ctx) return
      switch (e) {
        case "fire":
          tone("square", 220, 70, 0.07, 0.25)
          hiss(3200, 1.2, 0.05, 0.5)
          break
        case "punch":
          tone("square", 140, 45, 0.14, 0.35)
          hiss(1800, 0.8, 0.12, 0.7)
          break
        case "empty":
          tone("square", 900, 800, 0.03, 0.08)
          break
        case "enemyPain":
          hiss(2400, 2, 0.09, 0.5)
          break
        case "enemyDie":
          hiss(1600, 1.5, 0.35, 0.6, 0, 300)
          tone("sawtooth", 240, 60, 0.3, 0.12)
          break
        case "enemyAttack":
          tone("sawtooth", 160, 120, 0.12, 0.08)
          break
        case "pin":
          tone("sine", 1100, 520, 0.18, 0.12)
          break
        case "hurt":
          tone("square", 120, 60, 0.18, 0.3)
          break
        case "pickup":
          tone("triangle", 660, 660, 0.08, 0.25)
          tone("triangle", 990, 990, 0.12, 0.25, 0.07)
          break
        case "key":
          ;[523, 659, 784].forEach((f, i) => tone("triangle", f, f, 0.12, 0.25, i * 0.08))
          break
        case "door":
          hiss(500, 0.7, 0.45, 0.35, 0, 220)
          break
        case "locked":
          tone("square", 92, 88, 0.25, 0.2)
          break
        case "secret":
          ;[392, 494, 587, 784, 988].forEach((f, i) => tone("triangle", f, f, 0.14, 0.22, i * 0.07))
          break
        case "exit":
          tone("sine", 880, 880, 1.2, 0.3)
          tone("sine", 1320, 1320, 1.2, 0.18, 0.02)
          break
        case "death":
          tone("sawtooth", 300, 40, 1.1, 0.22)
          break
        default:
          break
      }
    },
  }
}
