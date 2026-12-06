import assert from "node:assert/strict"
import { test } from "node:test"
import { saveBest, type ScoreStore, standing } from "../blocks/wick/src/scores.ts"

function fakeStore(initial: number | null, over: Partial<ScoreStore> = {}) {
  const state = { lit: initial, writes: [] as string[] }
  const store: ScoreStore = {
    read: async () => (state.lit === null ? { status: "none" } : { status: "row", key: "you", lit: state.lit }),
    update: async (_key, lit) => { state.writes.push(`update ${lit}`); state.lit = lit; return { status: "ok", lit } },
    create: async lit => { state.writes.push(`create ${lit}`); state.lit = lit; return { status: "ok", lit } },
    ...over,
  }
  return { state, store }
}

test("a better score updates the row", async () => {
  const { state, store } = fakeStore(4)
  assert.deepEqual(await saveBest(7, store), { status: "saved", best: 7 })
  assert.deepEqual(state.writes, ["update 7"])
})

test("an equal or lower score writes nothing", async () => {
  const { state, store } = fakeStore(7)
  assert.deepEqual(await saveBest(7, store), { status: "kept", best: 7 })
  assert.deepEqual(await saveBest(2, store), { status: "kept", best: 7 })
  assert.deepEqual(state.writes, [])
})

test("no player row yet: creates one", async () => {
  const { state, store } = fakeStore(null)
  assert.deepEqual(await saveBest(3, store), { status: "saved", best: 3 })
  assert.deepEqual(state.writes, ["create 3"])
})

test("an unreadable database never creates a duplicate row", async () => {
  const { state, store } = fakeStore(null, { read: async () => ({ status: "error", reason: "offline" }) })
  assert.deepEqual(await saveBest(3, store), { status: "failed", reason: "offline" })
  assert.deepEqual(state.writes, [])
})

test("a rejected write is reported as failed, and a retry can succeed", async () => {
  const { state, store } = fakeStore(1)
  const update = store.update
  store.update = async () => ({ status: "error", reason: "permission_denied" })
  assert.deepEqual(await saveBest(5, store), { status: "failed", reason: "permission_denied" })
  assert.equal(state.lit, 1)
  store.update = update
  assert.deepEqual(await saveBest(5, store), { status: "saved", best: 5 })
})

test("a write that timed out but landed counts as saved", async () => {
  const { state, store } = fakeStore(1)
  store.update = async (_key, lit) => { state.lit = lit; return { status: "error", reason: "request_timeout" } }
  assert.deepEqual(await saveBest(5, store), { status: "saved", best: 5 })
})

test("a write Notion confirms with another value is not called saved", async () => {
  const { store } = fakeStore(1, { update: async () => ({ status: "ok", lit: 1 }) })
  assert.equal((await saveBest(5, store)).status, "failed")
})

test("standing counts rivals ahead and names the next one to beat", () => {
  const rows = [
    { key: "a", pilot: "Odile", lit: 24, isPlayer: false },
    { key: "b", pilot: "Teodor", lit: 5, isPlayer: false },
    { key: "c", pilot: "Mabel", lit: 2, isPlayer: false },
    { key: "y", pilot: "You", lit: 0, isPlayer: true },
  ]
  assert.deepEqual(standing(rows, 0), { rank: 4, of: 4, next: { pilot: "Mabel", lit: 2 } })
  assert.deepEqual(standing(rows, 5), { rank: 2, of: 4, next: { pilot: "Odile", lit: 24 } })
  assert.deepEqual(standing(rows, 30), { rank: 1, of: 4, next: null })
})
