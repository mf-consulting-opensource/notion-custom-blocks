// Wind, the odd note, and a bell when a tree is planted. All synthesised, off until asked for.
export class Sound {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private timer = 0 as unknown as ReturnType<typeof setTimeout>

  on() {
    if (!this.ctx) this.build()
    void this.ctx!.resume()
    this.out!.gain.setTargetAtTime(0.5, this.ctx!.currentTime, 1.2)
    this.wander()
  }
  off() {
    clearTimeout(this.timer)
    if (this.ctx) this.out!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4)
  }
  close() {
    clearTimeout(this.timer)
    void this.ctx?.close()
  }

  private build() {
    const c = (this.ctx = new AudioContext())
    const out = (this.out = c.createGain())
    out.gain.value = 0
    out.connect(c.destination)
    // Brown noise through two slow filters: near leaves and far air.
    const noise = c.createBuffer(2, c.sampleRate * 8, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = noise.getChannelData(ch)
      let v = 0
      for (let i = 0; i < d.length; i++) d[i] = (v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02) * 3.2
      for (let i = 0, n = 4000; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n)
    }
    for (const [type, f, q, gain, rate, depth] of [["lowpass", 420, 0.4, 0.42, 0.07, 0.2], ["bandpass", 2300, 0.5, 0.5, 0.11, 0.3]] as const) {
      const s = c.createBufferSource()
      s.buffer = noise
      s.loop = true
      s.loopEnd = 8 - 4000 / c.sampleRate
      const filter = c.createBiquadFilter()
      filter.type = type
      filter.frequency.value = f
      filter.Q.value = q
      const g = c.createGain()
      g.gain.value = gain
      const lfo = c.createOscillator(), amount = c.createGain()
      lfo.frequency.value = rate
      amount.gain.value = depth
      lfo.connect(amount).connect(g.gain)
      lfo.start()
      s.connect(filter).connect(g).connect(out)
      s.start()
    }
  }

  private note(f: number, gain: number, length: number, delay = 0) {
    const c = this.ctx
    if (!c || !this.out) return
    const t = c.currentTime + 0.02 + delay
    for (const [ratio, level, decay] of [[1, 1, 1], [2.01, 0.28, 0.6], [3.02, 0.1, 0.35]] as const) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.value = f * ratio
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(gain * level, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + length * decay)
      o.connect(g).connect(this.out)
      o.start(t)
      o.stop(t + length * decay + 0.05)
    }
  }
  private wander() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      const scale = [293.66, 329.63, 392, 440, 493.88, 587.33]
      this.note(scale[Math.floor(Math.random() * scale.length)], 0.045, 5)
      if (Math.random() < 0.4) this.note(scale[Math.floor(Math.random() * 3)] / 2, 0.04, 6, 0.6)
      this.wander()
    }, 5000 + Math.random() * 9000)
  }
  begin() { this.note(293.66, 0.1, 4) }
  planted() { [293.66, 440, 587.33, 880].forEach((f, i) => this.note(f, 0.13 - i * 0.02, 7, i * 0.22)) }
  drops() { for (let i = 0; i < 7; i++) this.note(900 + Math.random() * 900, 0.02, 0.5, i * 0.09 + Math.random() * 0.05) }
}
