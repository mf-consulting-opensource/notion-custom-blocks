// Mentions: `@Name` in a post's copy → a LinkedIn mention of a registered entity.
// Pure: used by the block (autocomplete, preview) and by whatever publishes (send time).
// The copy keeps plain `@Name`; resolution drops the `@` (LinkedIn shows the name
// only), also for unregistered names (`@Quill` → `Quill`),
// and returns spans into the SENT text.

export type MentionKind = "person" | "organization"
/** A mentionable LinkedIn entity. `name` is exactly as LinkedIn shows it (person mentions must match it, case-sensitively). */
export type MentionEntity = { name: string; kind: MentionKind; urn: string; url: string }
/** One mention in the sent text; offsets are JavaScript string indices (UTF-16 units). */
export type Mention = { entity: MentionEntity; start: number; length: number }
export type Resolution = {
  text: string
  mentions: Mention[]
  /** `@Word`s that match no entity, with the word's index in the sent text (they post as plain text, `@` removed). */
  unregistered: Array<{ at: number; word: string }>
}

const WORD = /[\p{L}\p{N}_]/u
const WORD_RUN = /^[\p{L}\p{N}_]+/u
const isWord = (ch: string | undefined) => ch !== undefined && WORD.test(ch)
/** The whole code point starting at `i` / ending right before `i` (emoji and other astral characters are two UTF-16 units). */
const charAt = (s: string, i: number) => (i < s.length ? String.fromCodePoint(s.codePointAt(i)!) : undefined)
const charBefore = (s: string, i: number) => {
  if (i <= 0) return undefined
  const low = s.charCodeAt(i - 1)
  return low >= 0xdc00 && low <= 0xdfff && i >= 2 ? s.slice(i - 2, i) : s[i - 1]
}
/** An `@` can open a mention at the start, or after anything but a word character or another `@` (`@@Name` stays literal). */
const opensMention = (s: string, i: number) => {
  const prev = charBefore(s, i)
  return !isWord(prev) && prev !== "@"
}

/**
 * The copy as it goes to LinkedIn, with its mentions. Entities whose name doesn't start
 * with a letter, digit or `_`, or contains an `@`, are ignored, so the sent text never
 * depends on the registry (`sentText`): matching a queued post by its text stays safe
 * while the registry changes.
 */
export function resolveMentions(copy: string, registry: MentionEntity[]): Resolution {
  const { text, mentions, unregistered } = scan(copy, registry)
  return { text, mentions, unregistered }
}

/** A `@Name` in the copy (copy indices, `@` included), for the editor: registered (with its entity) or not. */
export type CopyMark = { start: number; end: number; entity: MentionEntity | null }

/** Where the copy's `@Name`s are, as typed: the editor colours them. */
export function markCopy(copy: string, registry: MentionEntity[]): CopyMark[] {
  return scan(copy, registry).marks
}

/** A name the scan can match without changing the sent text (see resolveMentions). */
const usable = (e: MentionEntity) => isWord(charAt(e.name, 0)) && !e.name.includes("@")

function scan(copy: string, registry: MentionEntity[]): Resolution & { marks: CopyMark[] } {
  const names = registry.filter(usable).sort((a, b) => b.name.length - a.name.length)
  let text = ""
  const mentions: Mention[] = []
  const unregistered: Resolution["unregistered"] = []
  const marks: CopyMark[] = []
  let i = 0
  while (i < copy.length) {
    const at = copy.indexOf("@", i)
    if (at === -1) break
    text += copy.slice(i, at)
    i = at + 1
    if (!opensMention(copy, at)) {
      text += "@"
      continue
    }
    const entity = names.find((e) => copy.startsWith(e.name, at + 1) && !isWord(charAt(copy, at + 1 + e.name.length)))
    if (entity) {
      mentions.push({ entity, start: text.length, length: entity.name.length })
      marks.push({ start: at, end: at + 1 + entity.name.length, entity })
      text += entity.name
      i = at + 1 + entity.name.length
      continue
    }
    const word = WORD_RUN.exec(copy.slice(at + 1))?.[0]
    if (word) {
      unregistered.push({ at: text.length, word })
      marks.push({ start: at, end: at + 1 + word.length, entity: null })
    } else text += "@"
  }
  text += copy.slice(i)
  return { text, mentions, unregistered, marks }
}

/** The text LinkedIn gets for this copy, whatever the registry holds. */
export const sentText = (copy: string) => resolveMentions(copy, []).text

/** Copy for a sent text: puts the `@` back in front of each mention (unregistered names stay plain). */
export function copyFromSent(text: string, mentions: Array<Pick<Mention, "start">>): string {
  let out = text
  for (const start of [...new Set(mentions.map((m) => m.start))].sort((a, b) => b - a)) out = `${out.slice(0, start)}@${out.slice(start)}`
  return out
}

/**
 * A mention's span in the unit your publisher counts. The ONE place that decides it:
 * UTF-16 units (JavaScript string indices). If your publisher counts code points,
 * use `Array.from(text.slice(0, m.start)).length` etc.
 */
export function publisherSpan(_text: string, m: Mention): { start: number; length: number } {
  return { start: m.start, length: m.length }
}

const MAX_QUERY = 40

/** The `@query` the caret is in, for autocomplete; null when the caret is not in one. */
export function mentionAt(copy: string, caret: number): { start: number; query: string } | null {
  if (caret <= 0) return null
  const lineStart = copy.lastIndexOf("\n", caret - 1) + 1
  const at = copy.lastIndexOf("@", caret - 1)
  if (at < lineStart || caret - at - 1 > MAX_QUERY || !opensMention(copy, at)) return null
  return { start: at, query: copy.slice(at + 1, caret) }
}

/** Registry entries for an autocomplete query: name prefix, then word prefix, then substring; shorter names first. */
export function suggest(query: string, registry: MentionEntity[], limit = 6): MentionEntity[] {
  const q = query.toLowerCase()
  const rank = (e: MentionEntity) => {
    const n = e.name.toLowerCase()
    if (n.startsWith(q)) return 0
    if (n.split(/\s+/).some((w) => w.startsWith(q))) return 1
    return n.includes(q) ? 2 : -1
  }
  return registry
    .filter((e) => e.name)
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || (q ? a.e.name.length - b.e.name.length : 0) || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((x) => x.e)
}

const ORG_PATHS = new Set(["company", "showcase", "school"])

/** A LinkedIn company/showcase/school (organization) or `/in/` (person) URL → kind, vanity name and canonical URL. */
export function parseLinkedInUrl(raw: string): { kind: MentionKind; vanityName: string; url: string } | null {
  const s = raw.trim()
  if (!s) return null
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null
  const [section, vanity] = u.pathname.split("/").filter(Boolean)
  if (!section || !vanity) return null
  const kind: MentionKind | null = section === "in" ? "person" : ORG_PATHS.has(section) ? "organization" : null
  if (!kind) return null
  let vanityName: string
  try {
    vanityName = decodeURIComponent(vanity)
  } catch {
    return null
  }
  return { kind, vanityName, url: `https://www.linkedin.com/${section}/${vanity}` }
}

/** The URN's id part (`urn:li:organization:123` → `123`). */
export const urnId = (urn: string) => urn.slice(urn.lastIndexOf(":") + 1)

/** The entity's LinkedIn vanity name (some publishing APIs require one), from its URL; the URN's id when the URL has none. */
export function vanityOf(e: MentionEntity): string {
  return parseLinkedInUrl(e.url)?.vanityName ?? urnId(e.urn)
}

/** A URN a LinkedIn mention can point at. */
export const MENTION_URN = /^urn:li:(person|organization):[A-Za-z0-9_-]+$/

/** The kind a mention URN names, or null for anything else. */
export function kindOfUrn(urn: string): MentionKind | null {
  return (MENTION_URN.exec(urn)?.[1] as MentionKind | undefined) ?? null
}

/**
 * An organization URN from what you paste: the number, the URN, or a LinkedIn URL that
 * carries the number (the company's "See all N employees" link: `currentCompany=["123"]`,
 * or `/company/123/`). Null when none of those.
 */
export function organizationUrn(raw: string): string | null {
  const s = raw.trim()
  if (/^\d+$/.test(s)) return `urn:li:organization:${s}`
  if (kindOfUrn(s) === "organization") return s
  let decoded = s
  try {
    decoded = decodeURIComponent(s)
  } catch {
    // keep as pasted
  }
  const id = /currentCompany=\[?"?(\d+)/.exec(decoded)?.[1] ?? /linkedin\.com\/company\/(\d+)(?:[/?#]|$)/.exec(decoded)?.[1]
  return id ? `urn:li:organization:${id}` : null
}

/** The registry's Kind labels. */
export const KIND_LABEL: Record<MentionKind, string> = { person: "Person", organization: "Organization" }

/**
 * A registry row's fields → an entity, or null if it can't be mentioned (no name, no
 * valid URN). A bare number is an organization id when Kind says Organization; a bare
 * person id is never trusted (people need their full URN, `urn:li:person:…`).
 * A publisher should read Mentions rows with this too, so both read rows alike.
 */
export function entityFrom(row: { name: string; kind: string | null; urn: string; url: string | null }): MentionEntity | null {
  const name = row.name.trim()
  const raw = row.urn.trim()
  const urn = kindOfUrn(raw) ? raw : row.kind === KIND_LABEL.organization && /^\d+$/.test(raw) ? `urn:li:organization:${raw}` : null
  if (!name || !urn) return null
  return { name, kind: kindOfUrn(urn)!, urn, url: parseLinkedInUrl(row.url ?? "")?.url ?? "" }
}
