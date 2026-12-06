// Sample data: Marrow Sound Ferries, a ferry company that does not exist. Every name and figure is invented.
// The quarter is the current one and the check-ins fall on the last nine Mondays, so the sample always looks current.
// Key result: [name, unit, start, actual, target, weight, owner, trajectory]
// trajectory = share of the way from start to actual at each weekly check-in; the last is always 1.
const steady = [0.1, 0.24, 0.36, 0.52, 0.66, 0.82, 1]
const late = [0, 0.04, 0.08, 0.2, 0.46, 0.74, 1]
const early = [0.3, 0.55, 0.7, 0.8, 0.88, 1]
const bumpy = [0.15, 0.4, 0.28, 0.56, 0.5, 0.78, 0.7, 1]

const DAY = 86_400_000
const today = new Date()
export const QUARTER = `Q${Math.floor(today.getUTCMonth() / 3) + 1} ${today.getUTCFullYear()}`
export const OBJECTIVES = [
  {
    name: "Win back the morning commuter", owner: "Tomas Brevik", weight: 25,
    krs: [
      ["Weekday riders before 9 am", "riders", 3200, 3900, 5000, 35, "Tomas Brevik", [0.06, 0.14, 0.2, 0.34, 0.3, 0.57, 0.71, 0.86, 1]],
      ["Commuter passes sold", "passes", 820, 1180, 1500, 25, "Lena Okafor", steady],
      ["Refund requests per 1,000 trips", "requests", 22, 13, 8, 15, "Ravi Sandoval", bumpy],
      ["Rating of the 6:40 boat", "stars", 3.4, 4.0, 4.5, 15, "Lena Okafor", steady],
      ["Bike spaces added", "spaces", 0, 72, 120, 10, "Mira Castellan", late],
    ],
  },
  {
    name: "Make every sailing leave on time", owner: "Ines Halloran", weight: 30,
    krs: [
      ["Sailings leaving within 5 minutes", "%", 78, 91, 94, 30, "Ines Halloran", steady],
      ["Average boarding time", "min", 19, 13, 12, 25, "Jonas Petrel", bumpy],
      ["Cancelled sailings a month", "sailings", 14, 3, 0, 25, "Ines Halloran", steady],
      ["Crew changeovers without delay", "%", 61, 79, 90, 10, "Oda Whitlock", early],
      ["Engine faults found at sea", "faults", 9, 4, 2, 10, "Jonas Petrel", late],
    ],
  },
  {
    name: "Halve the fuel we burn per crossing", owner: "Sunniva Darrow", weight: 20,
    krs: [
      ["Fuel per crossing", "litres", 410, 347, 205, 40, "Sunniva Darrow", steady],
      ["Crossings sailed on battery", "%", 0, 13, 40, 30, "Pavel Lindqvist", late],
      ["Captains trained in slow approach", "captains", 4, 19, 26, 15, "Oda Whitlock", early],
      ["Engine idling at the pier", "min", 11, 3, 0, 10, "Pavel Lindqvist", steady],
      ["Hulls cleaned", "hulls", 0, 7, 6, 5, "Jonas Petrel", early],
    ],
  },
  {
    name: "Make the terminal a good place to wait", owner: "Mira Castellan", weight: 15,
    krs: [
      ["Passengers happy with the terminal", "%", 52, 63, 75, 25, "Mira Castellan", steady],
      ["Queue for coffee at 7 am", "min", 14, 8, 5, 20, "Ravi Sandoval", bumpy],
      ["Seats under cover", "seats", 90, 210, 260, 20, "Mira Castellan", early],
      ["Departure screens showing live times", "screens", 2, 9, 14, 15, "Pavel Lindqvist", late],
      ["Broken ticket machines", "machines", 7, 1, 0, 10, "Ravi Sandoval", steady],
      ["Step-free routes to the boat", "routes", 1, 2, 4, 10, "Mira Castellan", [0, 0, 0, 1, 1]],
    ],
  },
  {
    name: "Keep the best crew on the water", owner: "Oda Whitlock", weight: 10,
    krs: [
      ["Crew who would recommend working here", "%", 58, 71, 80, 30, "Oda Whitlock", steady],
      ["Crew leaving this quarter", "people", 12, 4, 3, 25, "Oda Whitlock", bumpy],
      ["Shifts published 3 weeks ahead", "%", 35, 82, 100, 20, "Lena Okafor", early],
      ["Open deckhand roles", "roles", 11, 6, 0, 15, "Ines Halloran", late],
      ["Crew with a second licence", "people", 16, 24, 40, 10, "Jonas Petrel", late],
    ],
  },
]

// Notes by key result name, in check-in order. Missing entries stay empty.
const NOTES = {
  "Weekday riders before 9 am": [
    "First count after the timetable change.",
    "Second 6:40 sailing added on Tuesdays.",
    "Small rise. School holidays start next week.",
    "Back to school, best week so far.",
    "Two storm days with no early boat.",
    "Employer passes went live at the harbour offices.",
    "Full boat on three mornings.",
    "6:40 sailing now runs every weekday.",
    "Steady growth. The 7:20 boat still has room.",
  ],
  "Cancelled sailings a month": ["", "Spare crew rota started.", "", "One cancellation for fog.", "", "", "Second standby captain in place."],
  "Average boarding time": ["", "Two ramps open at once.", "Ramp B closed for repairs.", "Ramp B is back.", "", "", "Busy weekend, slower boarding.", "Tickets now scanned in the queue."],
  "Fuel per crossing": ["", "New cruising speed on the long route.", "", "", "Headwinds most of the week.", "", "Clean hulls are starting to show."],
  "Hulls cleaned": ["", "", "", "", "All six planned hulls are done.", "The spare boat was cleaned as well."],
  "Refund requests per 1,000 trips": ["", "", "Ticket app was down on Wednesday.", "", "", "", "", "Delay refunds are now automatic."],
  "Crossings sailed on battery": ["Waiting for the pier charger.", "", "", "Charger connected.", "First full week on battery.", "", ""],
}

const midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
const lastMonday = midnight - ((today.getUTCDay() + 6) % 7) * DAY
const MONDAYS = Array.from({ length: 9 }, (_, i) => new Date(lastMonday - (8 - i) * 7 * DAY).toISOString().slice(0, 10))
const decimals = n => (String(n).split(".")[1] ?? "").length
const round = (n, d) => Number(n.toFixed(d))

export function keyResults() {
  return OBJECTIVES.flatMap((o, oi) => o.krs.map(([name, unit, start, actual, target, weight, owner, path], i) => {
    const d = Math.max(decimals(start), decimals(actual), decimals(target))
    const days = MONDAYS.slice(-path.length)
    const checkins = path.map((share, n) => ({
      date: days[n],
      value: n === path.length - 1 ? actual : round(start + (actual - start) * share, d),
      note: NOTES[name]?.[n] ?? "",
    }))
    return { objective: o.name, oi, name, unit, start, actual, target, weight, owner, order: i + 1, direction: target < start ? "Lower is better" : "Higher is better", checkins }
  }))
}
