// Notion takes at most 2,000 characters per rich text run; longer copy is split into runs.

/** Notion's limit per rich text run, in UTF-16 units (`.length`): most emoji count as two. */
const CHUNK = 2000

export function richText(text: string) {
  const runs: Array<{ type: "text"; text: { content: string } }> = []
  for (let i = 0; i < text.length; ) {
    let end = Math.min(i + CHUNK, text.length)
    // The cut falls inside a surrogate pair: leave the whole emoji to the next run.
    if (end < text.length && text.codePointAt(end - 1)! > 0xffff) end--
    runs.push({ type: "text", text: { content: text.slice(i, end) } })
    i = end
  }
  return runs
}
