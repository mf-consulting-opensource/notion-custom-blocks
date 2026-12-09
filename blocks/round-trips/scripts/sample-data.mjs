// Invented sample data: Hollow Oak Bakery's morning deliveries in Berlin. Business, driver and customer names are
// made up; the coordinates are ordinary places in the city. Used by `npm run seed` and the dev-shell files in data/.
export const DRIVERS = [
  { key: "d1", name: "Ilka Morrow", depot: "Kreuzberg bakehouse", lat: 52.4975, lng: 13.418 },
  { key: "d2", name: "Tomasz Brenner", depot: "Prenzlauer Berg depot", lat: 52.54, lng: 13.413 },
  { key: "d3", name: "Wren Adebayo", depot: "Charlottenburg depot", lat: 52.505, lng: 13.305 },
]

export const STOPS = [
  // Ilka: 6 stops
  { key: "s01", name: "The Paper Kite café", lat: 52.4893, lng: 13.424, driver: "d1" },
  { key: "s02", name: "Quiet Fox deli", lat: 52.495, lng: 13.437, driver: "d1" },
  { key: "s03", name: "Birch & Button", lat: 52.486, lng: 13.408, driver: "d1" },
  { key: "s04", name: "Lantern Lane kiosk", lat: 52.501, lng: 13.403, driver: "d1" },
  { key: "s05", name: "Sunday Loaf café", lat: 52.48, lng: 13.433, driver: "d1" },
  { key: "s06", name: "Hearth & Hare", lat: 52.4925, lng: 13.392, driver: "d1" },
  // Tomasz: 8 stops, plus one without a location
  { key: "s07", name: "Mossy Gate café", lat: 52.5345, lng: 13.425, driver: "d2" },
  { key: "s08", name: "Little Owl lunchroom", lat: 52.544, lng: 13.427, driver: "d2" },
  { key: "s09", name: "Copper Spoon", lat: 52.548, lng: 13.405, driver: "d2" },
  { key: "s10", name: "Tidepool kiosk", lat: 52.53, lng: 13.401, driver: "d2" },
  { key: "s11", name: "Juniper House", lat: 52.536, lng: 13.395, driver: "d2" },
  { key: "s12", name: "Bramble & Bell", lat: 52.5505, lng: 13.418, driver: "d2" },
  { key: "s13", name: "Velvet Crumb", lat: 52.5255, lng: 13.412, driver: "d2" },
  { key: "s14", name: "Halfmoon deli", lat: 52.541, lng: 13.435, driver: "d2" },
  { key: "s15", name: "Northwind office canteen", lat: null, lng: null, driver: "d2" },
  // Wren: 14 stops (above the exact limit of 12, so this tour is labelled approximate)
  { key: "s16", name: "Ivy Lantern", lat: 52.511, lng: 13.31, driver: "d3" },
  { key: "s17", name: "Stillwater café", lat: 52.516, lng: 13.295, driver: "d3" },
  { key: "s18", name: "Pocket Garden", lat: 52.5, lng: 13.317, driver: "d3" },
  { key: "s19", name: "Fern & Fable", lat: 52.495, lng: 13.325, driver: "d3" },
  { key: "s20", name: "Old Mill kiosk", lat: 52.489, lng: 13.31, driver: "d3" },
  { key: "s21", name: "Marigold deli", lat: 52.487, lng: 13.335, driver: "d3" },
  { key: "s22", name: "Rookery canteen", lat: 52.493, lng: 13.345, driver: "d3" },
  { key: "s23", name: "Cobble Court", lat: 52.5, lng: 13.34, driver: "d3" },
  { key: "s24", name: "Wicker & Wool", lat: 52.524, lng: 13.33, driver: "d3" },
  { key: "s25", name: "Saltbox café", lat: 52.527, lng: 13.345, driver: "d3" },
  { key: "s26", name: "Linen Loft", lat: 52.52, lng: 13.32, driver: "d3" },
  { key: "s27", name: "Two Ravens", lat: 52.508, lng: 13.285, driver: "d3" },
  { key: "s28", name: "Harbour Lights", lat: 52.499, lng: 13.295, driver: "d3" },
  { key: "s29", name: "Tinderbox lunch", lat: 52.513, lng: 13.335, driver: "d3" },
  // Nobody's yet
  { key: "s30", name: "Sparrow Street pop-up", lat: 52.513, lng: 13.454, driver: null },
]
