import { describe, expect, it } from "vitest"
import { publisherSpan, copyFromSent, kindOfUrn, markCopy, mentionAt, organizationUrn, sentText, parseLinkedInUrl, resolveMentions, suggest, vanityOf, type MentionEntity } from "../blocks/scheduler/src/lib/mentions.ts"

const quorvy: MentionEntity = { name: "Quorvy", kind: "organization", urn: "urn:li:organization:12345678", url: "https://www.linkedin.com/company/quorvyhq" }
const quorvyAi: MentionEntity = { name: "Quorvy AI", kind: "organization", urn: "urn:li:organization:1", url: "https://www.linkedin.com/company/quorvy-ai" }
const imogen: MentionEntity = { name: "Imogen Hartley", kind: "person", urn: "urn:li:person:abc123", url: "https://www.linkedin.com/in/imogenhartley" }
const brisk: MentionEntity = { name: "Brisk Inc.", kind: "organization", urn: "urn:li:organization:2", url: "https://www.linkedin.com/company/brisk-inc" }
const registry = [quorvy, imogen, brisk]

/** The sent text under each mention's span. */
const spans = (r: ReturnType<typeof resolveMentions>) => r.mentions.map((m) => r.text.slice(m.start, m.start + m.length))

describe("resolveMentions", () => {
  it("drops the @ and marks the name", () => {
    const r = resolveMentions("big update from @Quorvy today", registry)
    expect(r.text).toBe("big update from Quorvy today")
    expect(r.mentions).toEqual([{ entity: quorvy, start: 16, length: 6 }])
    expect(r.unregistered).toEqual([])
  })

  it("resolves several mentions with offsets into the sent text", () => {
    const r = resolveMentions("@Quorvy's co-founder @Imogen Hartley, via @Brisk Inc. 😎", registry)
    expect(r.text).toBe("Quorvy's co-founder Imogen Hartley, via Brisk Inc. 😎")
    expect(spans(r)).toEqual(["Quorvy", "Imogen Hartley", "Brisk Inc."])
    expect(r.mentions.map((m) => m.entity.name)).toEqual(["Quorvy", "Imogen Hartley", "Brisk Inc."])
  })

  it("prefers the longest registered name", () => {
    expect(spans(resolveMentions("the new @Quorvy AI model", [quorvy, quorvyAi]))).toEqual(["Quorvy AI"])
    const r = resolveMentions("the new @Quorvy AI model", [quorvy])
    expect(r.text).toBe("the new Quorvy AI model")
    expect(spans(r)).toEqual(["Quorvy"])
  })

  it("needs a boundary after the name and before the @", () => {
    expect(resolveMentions("@Quorvyista", registry).mentions).toEqual([])
    expect(resolveMentions("mail hi@Quorvy.so", registry)).toEqual({ text: "mail hi@Quorvy.so", mentions: [], unregistered: [] })
    expect(spans(resolveMentions("(@Quorvy)", registry))).toEqual(["Quorvy"])
    expect(spans(resolveMentions("@Quorvy", registry))).toEqual(["Quorvy"])
    expect(spans(resolveMentions("x\n@Quorvy\n", registry))).toEqual(["Quorvy"])
  })

  it("treats _ and astral letters or digits as word characters on both sides", () => {
    expect(resolveMentions("@Quorvy_team", registry).mentions).toEqual([])
    expect(resolveMentions("@Quorvy𝟙", registry).mentions).toEqual([])
    expect(resolveMentions("𝒜@Quorvy", registry).mentions).toEqual([])
    expect(spans(resolveMentions("😎@Quorvy😎", registry))).toEqual(["Quorvy"])
  })

  it("is case-sensitive", () => {
    expect(resolveMentions("@quorvy", registry).mentions).toEqual([])
  })

  it("keeps @@Name literal", () => {
    expect(resolveMentions("@@Quorvy", registry)).toEqual({ text: "@@Quorvy", mentions: [], unregistered: [] })
  })

  it("posts unregistered mentions as plain text without the @ and reports where they are", () => {
    const r = resolveMentions("@Quorvy & @Quill x @Olaf_Berg2 @ alone, trailing @", registry)
    expect(r.text).toBe("Quorvy & Quill x Olaf_Berg2 @ alone, trailing @")
    expect(r.mentions).toHaveLength(1)
    expect(r.unregistered).toEqual([
      { at: 9, word: "Quill" },
      { at: 17, word: "Olaf_Berg2" },
    ])
  })

  it("counts offsets after emojis and line breaks in UTF-16 units", () => {
    const r = resolveMentions("🚀👀\n\n@Quorvy", registry)
    expect(r.mentions[0]).toMatchObject({ start: 6, length: 6 })
    expect(spans(r)).toEqual(["Quorvy"])
  })

  it("ignores empty names and leaves text without @ untouched", () => {
    expect(resolveMentions("plain text", [{ ...quorvy, name: "" }])).toEqual({ text: "plain text", mentions: [], unregistered: [] })
  })
})

describe("markCopy", () => {
  it("marks each @Name as typed, registered or not", () => {
    expect(markCopy("hi @Quorvy's @Quill, a@b @@x @", registry)).toEqual([
      { start: 3, end: 10, entity: quorvy },
      { start: 13, end: 19, entity: null },
    ])
    expect(markCopy("plain", registry)).toEqual([])
  })
})

describe("sentText", () => {
  it("does not depend on the registry", () => {
    const odd: MentionEntity = { ...quorvy, name: "(Quorvy)" }
    for (const copy of ["@Quorvy AI by @Imogen Hartley", "@Brisk Inc. & @Quill", "a@b @ @@Quorvy 🚀@Quorvy", "@(Quorvy) x"]) {
      expect(resolveMentions(copy, [...registry, quorvyAi, odd]).text).toBe(sentText(copy))
    }
    expect(resolveMentions("@(Quorvy)", [odd]).mentions).toEqual([])
  })

  it("holds for names with @, punctuation, spaces and emoji (review counterexample)", () => {
    const tricky: MentionEntity[] = ["Studio @Home", "Brisk Inc.", "A&B", "Quorvy", "Quorvy AI", "x_y", "🚀 Rocket", "Imogen Hartley", "Café"].map((name, i) => ({ ...quorvy, name, urn: `urn:li:organization:${i}` }))
    const parts = ["@Studio @Home", "@Brisk Inc.", "@A&B", "@Quorvy AI", "@@Quorvy", "a@Café", "@x_y!", "@🚀 Rocket", " ", "\n", "@", "Quorvy's", "@Imogen Hartley,", "😎@Quorvy", "mail@x.example"]
    // Every ordered pair and triple of fragments: the sent text must not depend on the registry.
    for (const a of parts) for (const b of parts) for (const c of ["", ...parts.slice(0, 5)]) {
      const copy = a + b + c
      expect(resolveMentions(copy, tricky).text, JSON.stringify(copy)).toBe(sentText(copy))
    }
    expect(resolveMentions("@Studio @Home", tricky).mentions).toEqual([])
  })
})

describe("copyFromSent", () => {
  it("puts the @ back before each mention", () => {
    const r = resolveMentions("🚀 @Quorvy and @Imogen Hartley, @Quill", registry)
    expect(copyFromSent(r.text, r.mentions)).toBe("🚀 @Quorvy and @Imogen Hartley, Quill")
    expect(copyFromSent("plain", [])).toBe("plain")
  })
})

describe("publisherSpan", () => {
  it("is the one place offsets become the publisher's (UTF-16 by default)", () => {
    const r = resolveMentions("🚀 @Quorvy", registry)
    expect(publisherSpan(r.text, r.mentions[0]!)).toEqual({ start: 3, length: 6 })
  })
})

describe("mentionAt", () => {
  it("finds the @query the caret is in", () => {
    expect(mentionAt("hi @Qu", 6)).toEqual({ start: 3, query: "Qu" })
    expect(mentionAt("hi @", 4)).toEqual({ start: 3, query: "" })
    expect(mentionAt("@Imogen Ha", 10)).toEqual({ start: 0, query: "Imogen Ha" })
    expect(mentionAt("hi @Quorvy there", 6)).toEqual({ start: 3, query: "Qu" })
  })

  it("is null outside a mention", () => {
    expect(mentionAt("hi there", 8)).toBeNull()
    expect(mentionAt("mail hi@No", 10)).toBeNull()
    expect(mentionAt("@No\nmore", 8)).toBeNull()
    expect(mentionAt("@" + "x".repeat(60), 61)).toBeNull()
    expect(mentionAt("@@No", 4)).toBeNull()
    expect(mentionAt("@No", 0)).toBeNull()
    expect(mentionAt("@No", 1)).toEqual({ start: 0, query: "" })
  })
})

describe("suggest", () => {
  const reg = [imogen, quorvyAi, quorvy, brisk]
  it("ranks name prefix, then word prefix, then substring; shorter first", () => {
    expect(suggest("qu", reg).map((e) => e.name)).toEqual(["Quorvy", "Quorvy AI"])
    expect(suggest("ha", reg).map((e) => e.name)).toEqual(["Imogen Hartley"])
    expect(suggest("rvy", reg).map((e) => e.name)).toEqual(["Quorvy", "Quorvy AI"])
    expect(suggest("inc", reg).map((e) => e.name)).toEqual(["Brisk Inc."])
  })

  it("lists everything by name for an empty query, and honours the limit", () => {
    expect(suggest("", reg).map((e) => e.name)).toEqual(["Brisk Inc.", "Imogen Hartley", "Quorvy", "Quorvy AI"])
    expect(suggest("", reg, 2)).toHaveLength(2)
  })
})

describe("parseLinkedInUrl", () => {
  it("reads company, showcase, school and profile URLs", () => {
    expect(parseLinkedInUrl("https://www.linkedin.com/company/quorvyhq/")).toEqual({ kind: "organization", vanityName: "quorvyhq", url: "https://www.linkedin.com/company/quorvyhq" })
    expect(parseLinkedInUrl("linkedin.com/company/quorvyhq/posts/?feedView=all")).toMatchObject({ kind: "organization", vanityName: "quorvyhq" })
    expect(parseLinkedInUrl("https://de.linkedin.com/showcase/quorvy-ai")).toEqual({ kind: "organization", vanityName: "quorvy-ai", url: "https://www.linkedin.com/showcase/quorvy-ai" })
    expect(parseLinkedInUrl("https://www.linkedin.com/school/larkmoor-college/")).toMatchObject({ kind: "organization", vanityName: "larkmoor-college" })
    expect(parseLinkedInUrl(" https://www.linkedin.com/in/imogenhartley?utm=x#top ")).toEqual({ kind: "person", vanityName: "imogenhartley", url: "https://www.linkedin.com/in/imogenhartley" })
    expect(parseLinkedInUrl("https://www.linkedin.com/in/j%C3%BCrgen-m")).toMatchObject({ vanityName: "jürgen-m" })
  })

  it("rejects anything else", () => {
    for (const u of ["", "quorvy", "https://www.linkedin.com/feed/", "https://www.linkedin.com/company/", "https://evil.example/company/quorvyhq", "https://linkedin.com.evil.example/in/x"]) {
      expect(parseLinkedInUrl(u)).toBeNull()
    }
  })
})

describe("vanityOf", () => {
  it("comes from the URL, else the URN's id", () => {
    expect(vanityOf(quorvy)).toBe("quorvyhq")
    expect(vanityOf({ ...quorvy, url: "" })).toBe("12345678")
  })
})

describe("organizationUrn", () => {
  it("reads the number, the URN, or a URL that carries the number", () => {
    expect(organizationUrn(" 12345678 ")).toBe("urn:li:organization:12345678")
    expect(organizationUrn("urn:li:organization:12345678")).toBe("urn:li:organization:12345678")
    expect(organizationUrn("https://www.linkedin.com/search/results/people/?currentCompany=%5B%2212345678%22%5D&origin=COMPANY_PAGE_CANNED_SEARCH")).toBe("urn:li:organization:12345678")
    expect(organizationUrn('https://www.linkedin.com/search/results/people/?currentCompany=["12345678"]')).toBe("urn:li:organization:12345678")
    expect(organizationUrn("https://www.linkedin.com/company/12345678/admin/")).toBe("urn:li:organization:12345678")
  })

  it("is null for anything else", () => {
    for (const s of ["", "quorvyhq", "https://www.linkedin.com/company/quorvyhq/", "urn:li:person:abc", "12a", "%E0%A4%A"]) expect(organizationUrn(s)).toBeNull()
  })
})

describe("kindOfUrn", () => {
  it("names person and organization URNs only", () => {
    expect(kindOfUrn("urn:li:person:abc-1_X")).toBe("person")
    expect(kindOfUrn("urn:li:organization:1")).toBe("organization")
    expect(kindOfUrn("urn:li:share:1")).toBeNull()
    expect(kindOfUrn("urn:li:person:")).toBeNull()
  })
})
