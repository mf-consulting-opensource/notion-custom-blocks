// Fixed time step: the simulation always advances in DT slices, whatever the display rate.

export const DT = 1 / 120
/** A frame longer than this (a hidden tab, a debugger) is treated as this long. */
export const MAX_FRAME = 0.25

export type Stepper = {
  /** Feeds real elapsed seconds; runs whole steps and returns the leftover fraction (0..1) for interpolation. */
  advance(elapsed: number): number
  reset(): void
  steps(): number
}

export function createStepper(step: (dt: number) => void): Stepper {
  let acc = 0
  let count = 0
  return {
    advance(elapsed) {
      acc += Math.min(Math.max(elapsed, 0), MAX_FRAME)
      // Tolerate float drift so 1/60 s frames run exactly two steps each.
      while (acc >= DT - 1e-9) {
        step(DT)
        acc -= DT
        count++
      }
      if (acc < 0) acc = 0
      return acc / DT
    },
    reset() {
      acc = 0
    },
    steps: () => count,
  }
}
