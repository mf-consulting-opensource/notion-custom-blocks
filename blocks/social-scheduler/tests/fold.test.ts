import { describe, expect, it } from "vitest"
import { foldInfo } from "../blocks/scheduler/src/lib/fold.ts"

// Fake measurement: 40 characters per visual line.
const lines = (s: string) => Math.max(1, Math.ceil(s.length / 40))
const DESKTOP = { maxLines: 3, cap: 210 }

describe("foldInfo", () => {
  it("returns null when the whole post shows", () => {
    expect(foldInfo("Short post.", lines, DESKTOP)).toBeNull()
    expect(foldInfo("One\nTwo\nThree", lines, DESKTOP)).toBeNull()
    expect(foldInfo("   ", lines, DESKTOP)).toBeNull()
  })

  it("folds after three lines at a paragraph break without a warning", () => {
    const f = foldInfo("Hook line.\nSecond line.\nThird line.\nFourth line is hidden.", lines, DESKTOP)!
    expect(f.cut).toBe("Hook line.\nSecond line.\nThird line.\n".length)
    expect(f.mid).toBe(false)
  })

  it("warns when the fold cuts a sentence and names the last words", () => {
    const text = "This is a very long opening sentence that keeps on going across many visual lines without any pause at all and then still keeps going further"
    const f = foldInfo(text, lines, DESKTOP)!
    expect(f.mid).toBe(true)
    expect(text.slice(0, f.cut).endsWith(" ") || text[f.cut] === " ").toBe(true)
    expect(f.tail.split(" ")).toHaveLength(4)
  })

  it("does not warn when the line above the fold ends a sentence", () => {
    const text = "First line ends here.\nSecond line too.\nThird is the last one shown.\nThe rest."
    expect(foldInfo(text, lines, DESKTOP)!.mid).toBe(false)
  })

  it("respects the character cap (mobile)", () => {
    const text = "word ".repeat(60).trim()
    const f = foldInfo(text, () => 1, { maxLines: 3, cap: 140 })!
    expect(f.cut).toBeLessThanOrEqual(140)
    expect(f.chars).toBeLessThanOrEqual(140)
  })
})
