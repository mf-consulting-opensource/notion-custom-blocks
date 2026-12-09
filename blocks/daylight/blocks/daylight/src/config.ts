import type { Place } from "./weather.ts"

// The two settings to change for your own place. Rebuild and redeploy after changing them.

/** Where the weather is for. Any latitude and longitude Open-Meteo covers; the label is shown next to it. */
export const PLACE: Place = { label: "Berlin", latitude: 52.52, longitude: 13.405 }

/**
 * The time zone the page lives in (an IANA name): the clock, the greeting, what counts as "today",
 * and the times written to Notion. Everyone who opens the page sees this zone, wherever they are.
 */
export const ZONE = "Europe/Berlin"
