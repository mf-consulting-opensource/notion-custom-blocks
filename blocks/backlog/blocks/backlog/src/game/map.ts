// The one level of BACKLOG: sub-basement B7, built from rectangles so it stays readable and testable.
// Grid cells: 0 floor, 1..9 walls (texture ids), plus door cells kept in `doors`.

export const WALL = {
  office: 1,
  cubicle: 2,
  rack: 3,
  shelf: 4,
  lift: 5,
  poster: 6,
  posterB: 7,
  pipes: 8,
} as const

export type DoorKind = "door" | "key" | "secret"
export type ThingKind =
  | "stray" | "overdue" | "blocker"
  | "coffee" | "medkit" | "overtime" | "staples" | "punch" | "keycard"
  | "plant" | "cooler" | "papers" | "lamp"

export type DoorSpec = { x: number; y: number; kind: DoorKind }
export type ThingSpec = { x: number; y: number; kind: ThingKind }

export type Level = {
  width: number
  height: number
  /** Row-major wall ids; 0 is open floor. Door cells are 0 here and listed in `doors`. */
  cells: Uint8Array
  /** Floor style per cell: 0 carpet, 1 linoleum, 2 concrete. */
  floor: Uint8Array
  doors: DoorSpec[]
  things: ThingSpec[]
  start: { x: number; y: number; angle: number }
  /** Cells that count as the secret once the player stands in them. */
  secretCells: { x: number; y: number }[]
  /** Ceiling light panels (cell coordinates). */
  lights: { x: number; y: number }[]
}

export const BLOCKING: ReadonlySet<ThingKind> = new Set(["plant", "cooler", "lamp"])
export const ENEMIES: ReadonlySet<ThingKind> = new Set(["stray", "overdue", "blocker"])

export function buildLevel(): Level {
  const width = 34
  const height = 27
  const cells = new Uint8Array(width * height).fill(WALL.office)
  const floor = new Uint8Array(width * height)
  const set = (x: number, y: number, v: number) => { cells[y * width + x] = v }
  const rect = (x0: number, y0: number, x1: number, y1: number, v: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, v)
  }
  const floorRect = (x0: number, y0: number, x1: number, y1: number, v: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) floor[y * width + x] = v
  }

  // Break room (start).
  rect(2, 20, 7, 24, 0)
  floorRect(2, 20, 7, 24, 1)
  // The first corridor: posters, light panels, one stray at the far end.
  rect(4, 10, 6, 18, 0)
  set(3, 12, WALL.poster); set(7, 14, WALL.posterB); set(3, 16, WALL.poster); set(5, 9, WALL.posterB)
  set(3, 11, WALL.pipes); set(7, 17, WALL.pipes)
  // Cubicle hall, opening east of the corridor's top.
  rect(8, 2, 19, 11, 0)
  rect(7, 10, 7, 11, 0)
  for (const [x, y] of [[10, 4], [10, 5], [10, 6], [11, 4], [12, 4], [14, 7], [14, 8], [14, 9], [15, 7], [16, 7],
    [10, 9], [11, 9], [12, 9], [17, 3], [17, 4]] as const) set(x, y, WALL.cubicle)
  set(13, 1, WALL.poster); set(8, 1, WALL.posterB)
  // Server corridor: racks on both sides.
  rect(20, 5, 31, 6, 0)
  floorRect(20, 5, 31, 6, 2)
  rect(20, 4, 32, 4, WALL.rack); rect(20, 7, 32, 7, WALL.rack); rect(32, 5, 32, 6, WALL.rack)
  // Records hall: rows of archive shelves.
  rect(22, 8, 32, 20, 0)
  floorRect(22, 8, 32, 20, 1)
  rect(21, 8, 21, 20, WALL.shelf)
  for (const y of [11, 14, 17]) { rect(24, y, 26, y, WALL.shelf); rect(29, y, 31, y, WALL.shelf) }
  // Secret closet behind a shelf in the records hall's west wall.
  rect(19, 13, 20, 14, 0)
  floorRect(19, 13, 20, 14, 2)
  // Facilities office (keycard) with a short passage to the records hall.
  rect(9, 15, 18, 21, 0)
  rect(19, 18, 20, 18, 0)
  floorRect(9, 15, 20, 21, 2)
  set(14, 22, WALL.pipes); set(9, 14, WALL.pipes); set(16, 14, WALL.poster)
  // Lift lobby behind the keycard door.
  rect(28, 22, 32, 24, 0)
  floorRect(28, 22, 32, 24, 2)
  rect(28, 25, 32, 25, WALL.lift)

  const doors: DoorSpec[] = [
    { x: 5, y: 19, kind: "door" },
    { x: 27, y: 7, kind: "door" },
    { x: 21, y: 18, kind: "door" },
    { x: 30, y: 21, kind: "key" },
    { x: 21, y: 13, kind: "secret" },
  ]
  for (const d of doors) set(d.x, d.y, 0)

  const things: ThingSpec[] = [
    // Enemies
    { x: 5, y: 11, kind: "stray" },
    { x: 12, y: 6, kind: "stray" },
    { x: 16, y: 5, kind: "stray" },
    { x: 18, y: 9, kind: "overdue" },
    { x: 24, y: 6, kind: "stray" },
    { x: 28, y: 5, kind: "overdue" },
    { x: 31, y: 9, kind: "stray" },
    { x: 30, y: 15, kind: "overdue" },
    { x: 23, y: 16, kind: "stray" },
    { x: 16, y: 18, kind: "stray" },
    { x: 12, y: 17, kind: "blocker" },
    { x: 15, y: 20, kind: "blocker" },
    { x: 31, y: 23, kind: "overdue" },
    // Pickups
    { x: 3, y: 21, kind: "coffee" },
    { x: 9, y: 3, kind: "staples" },
    { x: 13, y: 10, kind: "coffee" },
    { x: 30, y: 6, kind: "staples" },
    { x: 27, y: 12, kind: "staples" },
    { x: 23, y: 19, kind: "coffee" },
    { x: 17, y: 16, kind: "punch" },
    { x: 9, y: 15, kind: "medkit" },
    { x: 10, y: 20, kind: "keycard" },
    { x: 18, y: 21, kind: "staples" },
    { x: 19, y: 13, kind: "overtime" },
    { x: 20, y: 14, kind: "staples" },
    { x: 32, y: 20, kind: "medkit" },
    { x: 31, y: 12, kind: "staples" },
    { x: 22, y: 20, kind: "staples" },
    // Furniture
    { x: 2, y: 20, kind: "cooler" },
    { x: 7, y: 24, kind: "plant" },
    { x: 19, y: 2, kind: "plant" },
    { x: 8, y: 2, kind: "plant" },
    { x: 19, y: 11, kind: "lamp" },
    { x: 4, y: 17, kind: "papers" },
    { x: 15, y: 3, kind: "papers" },
    { x: 26, y: 9, kind: "papers" },
    { x: 13, y: 16, kind: "papers" },
    { x: 18, y: 15, kind: "plant" },
    { x: 28, y: 22, kind: "plant" },
  ]

  const lights: { x: number; y: number }[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (cells[y * width + x] !== 0) continue
    if ((x + 2 * y) % 4 === 0) lights.push({ x, y })
  }

  return {
    width, height, cells, floor, doors, things, lights,
    start: { x: 5.5, y: 23.5, angle: -Math.PI / 2 },
    secretCells: [{ x: 19, y: 13 }, { x: 20, y: 13 }, { x: 19, y: 14 }, { x: 20, y: 14 }],
  }
}

export function wallAt(level: Level, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return WALL.office
  return level.cells[y * level.width + x]
}
