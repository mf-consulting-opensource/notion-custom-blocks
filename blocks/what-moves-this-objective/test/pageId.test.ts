import { describe, expect, it } from "vitest"
import { pageIdOf, sameId } from "../blocks/what-moves-this-objective/src/pageId"

describe("the containing page's id", () => {
  it("comes from the end of its URL", () => {
    expect(pageIdOf({ url: "https://www.notion.so/acme/Win-back-the-morning-commuter-1a2b3c4d5e6f40718293a4b5c6d7e8f9" })).toBe("1a2b3c4d5e6f40718293a4b5c6d7e8f9")
    expect(pageIdOf({ url: "https://www.notion.so/1A2B3C4D5E6F40718293A4B5C6D7E8F9?pvs=4" })).toBe("1a2b3c4d5e6f40718293a4b5c6d7e8f9")
  })
  it("matches a dashed row id", () => {
    expect(pageIdOf({ url: "https://www.notion.so/x-1a2b3c4d5e6f40718293a4b5c6d7e8f9" })).toBe(sameId("1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9"))
  })
  it("is missing without a URL", () => {
    expect(pageIdOf({ url: null })).toBeNull()
    expect(pageIdOf({ url: "https://www.notion.so/no-id-here" })).toBeNull()
  })
})
