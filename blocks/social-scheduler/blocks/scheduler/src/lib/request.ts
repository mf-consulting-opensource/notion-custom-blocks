// The Send Request token on a post row:
//   [<action>:]<id>@<requestedAt>[;run=<runId>@<claimedAt>][;tries=<n>][;deferred]
// The block writes the first part; a publisher may append its claim and try count.
// No Node APIs, so a publisher Worker can share it with the block.

/** dryrun: claim, stage and validate like a send, then restore the row — never publishes. */
/** edit: change a queued post's text at the publisher to the row's Content, keeping its schedule and media. */
export type RequestAction = "send" | "unschedule" | "reschedule" | "retry" | "dryrun" | "edit"
export type SendRequest = { action: RequestAction; id: string; at: string; claim: { run: string; at: string } | null; tries: number; deferred?: boolean }

const ACTIONS: RequestAction[] = ["send", "unschedule", "reschedule", "retry", "dryrun", "edit"]
const ISO = String.raw`\d{4}-\d{2}-\d{2}T[\d:.]+Z`
const RE = new RegExp(String.raw`^(?:([a-z]+):)?([A-Za-z0-9-]+)@(${ISO})(?:;run=([A-Za-z0-9-]+)@(${ISO}))?(?:;tries=(\d+))?(;deferred)?$`)

export function parseRequest(value: string | null | undefined): SendRequest | null {
  const m = RE.exec(value?.trim() ?? "")
  if (!m) return null
  const action = (m[1] ?? "send") as RequestAction
  if (!ACTIONS.includes(action)) return null
  return { action, id: m[2]!, at: m[3]!, claim: m[4] ? { run: m[4], at: m[5]! } : null, tries: Number(m[6] ?? 0), ...(m[7] ? { deferred: true } : {}) }
}

export function formatRequest(r: SendRequest): string {
  const head = `${r.action === "send" ? "" : `${r.action}:`}${r.id}@${r.at}`
  return head + (r.claim ? `;run=${r.claim.run}@${r.claim.at}` : "") + (r.tries ? `;tries=${r.tries}` : "") + (r.deferred ? ";deferred" : "")
}

export function newRequest(action: RequestAction, at: string, id: string = crypto.randomUUID()): string {
  return formatRequest({ action, id, at, claim: null, tries: 0 })
}
