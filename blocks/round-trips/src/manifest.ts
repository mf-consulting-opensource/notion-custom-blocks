// What the block needs from Notion. Keys on the left are what the code uses; rename the `name`s to fit your
// databases (keep the types), redeploy, and run setup again.
export const BLOCK_KEY = "round-trips"

export const DRIVERS_DATA_SOURCE = {
  name: "Drivers",
  description: "One row per driver, with the depot where each round trip starts and ends.",
  icon: { type: "emoji", emoji: "🚐" },
  properties: {
    name: { name: "Name", type: "title" },
    depot: { name: "Depot", type: "rich_text" },
    depotLat: { name: "Depot latitude", type: "number" },
    depotLng: { name: "Depot longitude", type: "number" },
  },
} as const

export const STOPS_DATA_SOURCE = {
  name: "Stops",
  description: "One row per stop, assigned to one driver.",
  icon: { type: "emoji", emoji: "📍" },
  properties: {
    name: { name: "Name", type: "title" },
    lat: { name: "Latitude", type: "number" },
    lng: { name: "Longitude", type: "number" },
    driver: { name: "Driver", type: "relation" },
  },
} as const
