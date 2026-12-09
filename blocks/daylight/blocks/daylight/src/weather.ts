// Weather from Open-Meteo (keyless). One origin, declared as the block's only network grant.
// Cached for 30 minutes; an older value is still shown, with its time, when a fresh one can't be had.

import { ZONE } from "./config.ts"

export type Place = { label: string; latitude: number; longitude: number }
export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm"
export type Weather = {
  temperature: number
  high: number | null
  low: number | null
  code: number
  isDay: boolean
  sky: Sky
  label: string
  /** When Open-Meteo answered, epoch ms. */
  at: number
}

export const ORIGIN = "https://api.open-meteo.com"
export const FRESH_MS = 30 * 60 * 1000
/** Older than this, a cached value is no longer worth showing. */
export const STALE_MS = 6 * 60 * 60 * 1000

export function forecastUrl(place: Place): string {
  const q = new URLSearchParams({
    latitude: place.latitude.toFixed(4),
    longitude: place.longitude.toFixed(4),
    current: "temperature_2m,weather_code,is_day",
    daily: "temperature_2m_max,temperature_2m_min",
    timezone: ZONE,
    forecast_days: "1",
  })
  return `${ORIGIN}/v1/forecast?${q}`
}

/** WMO weather interpretation codes, as Open-Meteo documents them, folded into eight skies. */
export function skyOf(code: number): { sky: Sky; label: string } {
  if (code === 0) return { sky: "clear", label: "Clear" }
  if (code === 1) return { sky: "partly", label: "Mostly clear" }
  if (code === 2) return { sky: "partly", label: "Partly cloudy" }
  if (code === 3) return { sky: "cloudy", label: "Overcast" }
  if (code === 45 || code === 48) return { sky: "fog", label: "Fog" }
  if (code >= 51 && code <= 57) return { sky: "drizzle", label: "Drizzle" }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { sky: "rain", label: code >= 80 ? "Showers" : "Rain" }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { sky: "snow", label: "Snow" }
  if (code >= 95) return { sky: "storm", label: "Thunderstorm" }
  return { sky: "cloudy", label: "Cloudy" }
}

/** Reads Open-Meteo's answer; null when it isn't the shape we asked for. */
export function parseForecast(body: unknown, now: number): Weather | null {
  const b = body as { current?: Record<string, unknown>; daily?: Record<string, unknown[]> } | null
  const c = b?.current
  const temperature = c?.temperature_2m, code = c?.weather_code
  if (typeof temperature !== "number" || typeof code !== "number") return null
  const first = (k: string) => {
    const v = b?.daily?.[k]?.[0]
    return typeof v === "number" ? v : null
  }
  return { temperature, code, isDay: c?.is_day !== 0, high: first("temperature_2m_max"), low: first("temperature_2m_min"), at: now, ...skyOf(code) }
}

export type CacheEntry = { key: string; weather: Weather }
export const cacheKey = (place: Place) => `daylight.weather.${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`

export function readCache(raw: string | null, place: Place): Weather | null {
  if (!raw) return null
  try {
    const e = JSON.parse(raw) as CacheEntry
    return e.key === cacheKey(place) && typeof e.weather?.temperature === "number" ? e.weather : null
  } catch {
    return null
  }
}

export type Freshness = "fresh" | "stale" | "expired"
export function freshness(w: Weather, now: number): Freshness {
  const age = now - w.at
  return age < FRESH_MS ? "fresh" : age < STALE_MS ? "stale" : "expired"
}

export const degrees = (n: number) => `${Math.round(n) === 0 ? 0 : Math.round(n)}°`
