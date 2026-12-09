import { useEffect, useState } from "react"
import { cacheKey, forecastUrl, freshness, FRESH_MS, parseForecast, readCache, type Place, type Weather } from "./weather.ts"

export type WeatherState =
  | { kind: "loading" }
  | { kind: "live"; weather: Weather }
  | { kind: "cached"; weather: Weather }
  | { kind: "off"; reason: "offline" | "blocked" }

let memory: string | null = null
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k) ?? memory
    } catch {
      return memory
    }
  },
  set: (k: string, v: string) => {
    memory = v
    try {
      localStorage.setItem(k, v)
    } catch {
      /* storage can be off inside the frame; memory keeps it for this visit */
    }
  },
}

export function useWeather(place: Place): WeatherState {
  const [state, setState] = useState<WeatherState>(() => {
    const cached = readCache(store.get(cacheKey(place)), place)
    if (cached && freshness(cached, Date.now()) === "fresh") return { kind: "live", weather: cached }
    return { kind: "loading" }
  })

  useEffect(() => {
    let alive = true
    const load = async () => {
      const cached = readCache(store.get(cacheKey(place)), place)
      if (cached && freshness(cached, Date.now()) === "fresh") return alive && setState({ kind: "live", weather: cached })
      try {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 10000)
        const res = await fetch(forecastUrl(place), { signal: ctrl.signal })
        clearTimeout(timer)
        const weather = res.ok ? parseForecast(await res.json(), Date.now()) : null
        if (!weather) throw new Error(`HTTP ${res.status}`)
        store.set(cacheKey(place), JSON.stringify({ key: cacheKey(place), weather }))
        if (alive) setState({ kind: "live", weather })
      } catch {
        if (!alive) return
        if (cached && freshness(cached, Date.now()) !== "expired") setState({ kind: "cached", weather: cached })
        // A fetch Notion blocks (grant not approved) fails like a network error; navigator.onLine tells them apart.
        else setState({ kind: "off", reason: navigator.onLine ? "blocked" : "offline" })
      }
    }
    load()
    const t = setInterval(load, FRESH_MS / 2)
    window.addEventListener("online", load)
    return () => {
      alive = false
      clearInterval(t)
      window.removeEventListener("online", load)
    }
  }, [place.latitude, place.longitude])

  return state
}
