import { describe, expect, it } from "vitest"
import { formatRequest, newRequest, parseRequest } from "../blocks/scheduler/src/lib/request.ts"

describe("send request token", () => {
  it("parses a plain block request as a send", () => {
    expect(parseRequest("3f1c@2026-11-23T10:00:00.000Z")).toEqual({ action: "send", id: "3f1c", at: "2026-11-23T10:00:00.000Z", claim: null, tries: 0 })
  })
  it("parses an action and a publisher claim", () => {
    expect(parseRequest("unschedule:ab@2026-11-23T10:00:00.000Z;run=r9@2026-11-23T10:00:05.000Z;tries=1")).toEqual({
      action: "unschedule", id: "ab", at: "2026-11-23T10:00:00.000Z", claim: { run: "r9", at: "2026-11-23T10:00:05.000Z" }, tries: 1,
    })
  })
  it("round-trips through formatRequest", () => {
    const r = { action: "reschedule" as const, id: "x", at: "2026-11-23T10:00:00.000Z", claim: { run: "r1", at: "2026-11-23T10:01:00.000Z" }, tries: 2 }
    expect(parseRequest(formatRequest(r))).toEqual(r)
  })
  it("carries the deferred marker", () => {
    const v = "x@2026-11-23T10:00:00.000Z;tries=1;deferred"
    expect(parseRequest(v)).toMatchObject({ tries: 1, deferred: true })
    expect(formatRequest(parseRequest(v)!)).toBe(v)
  })
  it("returns null for empty or malformed values", () => {
    expect(parseRequest(null)).toBeNull()
    expect(parseRequest("")).toBeNull()
    expect(parseRequest("garbage")).toBeNull()
    expect(parseRequest("delete:x@2026-11-23T10:00:00.000Z")).toBeNull()
    expect(parseRequest("dryrun:x@2026-11-23T10:00:00.000Z")).toMatchObject({ action: "dryrun" })
  })
  it("parses an edit request", () => {
    expect(parseRequest("edit:e1@2026-11-23T10:00:00.000Z;tries=1")).toMatchObject({ action: "edit", id: "e1", tries: 1 })
    expect(formatRequest(parseRequest("edit:e1@2026-11-23T10:00:00.000Z")!)).toBe("edit:e1@2026-11-23T10:00:00.000Z")
  })
  it("creates new requests", () => {
    const r = newRequest("send", "2026-11-23T10:00:00.000Z")
    expect(parseRequest(r)).toMatchObject({ action: "send", at: "2026-11-23T10:00:00.000Z", tries: 0 })
  })
})
