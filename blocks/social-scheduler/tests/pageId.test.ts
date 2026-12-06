import { expect, test } from "vitest"
import { pageId } from "../blocks/scheduler/src/pageId.ts"

test("openPage gets a dashed id from either form", () => {
  const dashed = "1a2b3c4d-0000-4000-8000-00000000abcd"
  expect(pageId(dashed.replace(/-/g, ""))).toBe(dashed)
  expect(pageId(dashed)).toBe(dashed)
})
