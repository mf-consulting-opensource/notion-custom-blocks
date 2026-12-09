import assert from "node:assert/strict"
import { test } from "node:test"
import { cacheKey, degrees, forecastUrl, freshness, parseForecast, readCache, skyOf, type Place } from "../src/weather.ts"
import { sceneIndex } from "../src/pick.ts"

const BERLIN: Place = { label: "Berlin", latitude: 52.52, longitude: 13.405 }
const SAMPLE = { current: { temperature_2m: 3.6, weather_code: 61, is_day: 1 }, daily: { temperature_2m_max: [5.1], temperature_2m_min: [-0.4] } }

test("asks the one granted origin for current weather and today's range", () => {
  const u = new URL(forecastUrl(BERLIN))
  assert.equal(u.origin, "https://api.open-meteo.com")
  assert.equal(u.searchParams.get("latitude"), "52.5200")
  assert.equal(u.searchParams.get("current"), "temperature_2m,weather_code,is_day")
  assert.equal(u.searchParams.get("timezone"), "Europe/Berlin")
})

test("parses an answer, rejects anything else", () => {
  const w = parseForecast(SAMPLE, 1000)
  assert.deepEqual(w, { temperature: 3.6, code: 61, isDay: true, high: 5.1, low: -0.4, at: 1000, sky: "rain", label: "Rain" })
  assert.equal(parseForecast({ current: {} }, 0), null)
  assert.equal(parseForecast(null, 0), null)
  assert.equal(parseForecast({ current: { temperature_2m: 1, weather_code: 0, is_day: 0 } }, 0)?.isDay, false)
})

test("WMO codes fold into eight skies", () => {
  const sky = (c: number) => skyOf(c).sky
  assert.deepEqual([0, 1, 2, 3, 45, 48, 51, 55, 61, 65, 80, 71, 86, 95, 99].map(sky), [
    "clear", "partly", "partly", "cloudy", "fog", "fog", "drizzle", "drizzle", "rain", "rain", "rain", "snow", "snow", "storm", "storm",
  ])
  assert.equal(skyOf(42).label, "Cloudy")
})

test("cache: fresh for 30 minutes, shown as stale up to 6 hours, then dropped", () => {
  const w = parseForecast(SAMPLE, 0)!
  assert.equal(freshness(w, 29 * 60000), "fresh")
  assert.equal(freshness(w, 31 * 60000), "stale")
  assert.equal(freshness(w, 7 * 3600000), "expired")
  const raw = JSON.stringify({ key: cacheKey(BERLIN), weather: w })
  assert.deepEqual(readCache(raw, BERLIN), w)
  assert.equal(readCache(raw, { ...BERLIN, latitude: 48.14 }), null, "another place is not this cache")
  assert.equal(readCache("{not json", BERLIN), null)
  assert.equal(readCache(null, BERLIN), null)
})

test("degrees round, and never show minus zero", () => {
  assert.equal(degrees(3.6), "4°")
  assert.equal(degrees(-0.4), "0°")
  assert.equal(degrees(-2.5), "-2°")
})

test("scene of the day: stable within a day, moves on the next, steps wrap", () => {
  const a = sceneIndex("2026-12-09", 8)
  assert.equal(sceneIndex("2026-12-09", 8), a)
  assert.equal(sceneIndex("2026-12-10", 8), (a + 1) % 8)
  assert.equal(sceneIndex("2026-12-09", 8, 8), a)
  assert.equal(sceneIndex("2026-12-09", 8, -1), (a + 7) % 8)
  assert.equal(sceneIndex("2026-12-09", 0), 0)
})
