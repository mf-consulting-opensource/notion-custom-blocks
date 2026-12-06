// Every sound is synthesised. Nothing plays, and no audio device is opened, until sound is switched on.

let audio: AudioContext | null = null
let master: GainNode | null = null

/** Returns whether sound is really on afterwards. */
export async function setSound(on: boolean): Promise<boolean> {
  if (!on) {
    await audio?.suspend()
    return false
  }
  try {
    if (!audio) {
      audio = new AudioContext()
      master = audio.createGain()
      master.gain.value = 0.28
      master.connect(audio.destination)
    }
    await audio.resume()
    return audio.state === "running"
  } catch {
    return false
  }
}

function note(type: OscillatorType, from: number, to: number, length: number, level: number, delay = 0) {
  if (!audio || !master || audio.state !== "running") return
  const start = audio.currentTime + delay
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  osc.frequency.exponentialRampToValueAtTime(to, start + length)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(level, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(master)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

const PENTATONIC = [392, 440, 523.25, 587.33, 659.25, 783.99]

export const play = {
  flap: () => note("triangle", 300, 520, 0.09, 0.4),
  lit: (score: number) => {
    const pitch = PENTATONIC[(score - 1) % PENTATONIC.length]
    note("sine", pitch, pitch, 0.32, 0.7)
    note("sine", pitch * 2, pitch * 2, 0.22, 0.25, 0.05)
  },
  crash: () => {
    note("square", 170, 48, 0.28, 0.45)
    note("triangle", 90, 36, 0.4, 0.8, 0.03)
  },
  best: () => [523.25, 659.25, 783.99, 1046.5].forEach((p, i) => note("sine", p, p, 0.34, 0.55, 0.35 + i * 0.1)),
}
