// Grid ray casting (DDA). Doors are thin panels across the middle of their cell that slide sideways.

export type DoorView = {
  /** 0 closed .. 1 fully open (slid away). */
  open: number
  /** "x": the panel runs along x (floor north and south of it). "y": the panel runs along y. */
  axis: "x" | "y"
  tex: number
}

export type GridView = {
  width: number
  height: number
  wall(x: number, y: number): number
  door(x: number, y: number): DoorView | undefined
}

export type Hit = {
  /** Ray parameter at the hit: position = origin + t * dir. For a unit dir this is the distance. */
  t: number
  cellX: number
  cellY: number
  tex: number
  /** Texture column 0..1 along the face. */
  u: number
  /** 0: hit a face of constant x (east/west), 1: constant y (north/south). */
  side: 0 | 1
  door: boolean
}

/** Texture used for the frame of a wall next to a door. */
export const JAMB_TEX = 12

/** Casts from (ox, oy) along (dx, dy) and returns the first wall or closed part of a door, or null past maxT. */
export function castRay(grid: GridView, ox: number, oy: number, dx: number, dy: number, maxT = 64): Hit | null {
  let cx = Math.floor(ox)
  let cy = Math.floor(oy)
  const stepX = dx < 0 ? -1 : 1
  const stepY = dy < 0 ? -1 : 1
  const deltaX = dx === 0 ? Infinity : Math.abs(1 / dx)
  const deltaY = dy === 0 ? Infinity : Math.abs(1 / dy)
  let sideX = dx === 0 ? Infinity : (dx < 0 ? ox - cx : cx + 1 - ox) * deltaX
  let sideY = dy === 0 ? Infinity : (dy < 0 ? oy - cy : cy + 1 - oy) * deltaY
  let tEnter = 0
  let prevDoor = false
  let side: 0 | 1 = 0
  for (let i = 0; i < 256; i++) {
    const door = grid.door(cx, cy)
    if (door) {
      // The origin cell can itself be a door (standing in a doorway).
      const hit = doorHit(door, cx, cy, ox, oy, dx, dy, tEnter, Math.min(sideX, sideY))
      if (hit) return hit.t > maxT ? null : hit
      prevDoor = true
    } else if (i > 0) {
      const tex = grid.wall(cx, cy)
      if (tex !== 0) {
        const px = ox + tEnter * dx
        const py = oy + tEnter * dy
        let u = side === 0 ? py - Math.floor(py) : px - Math.floor(px)
        // Keep textures the right way round on every face.
        if ((side === 0 && dx < 0) || (side === 1 && dy > 0)) u = 1 - u
        return { t: tEnter, cellX: cx, cellY: cy, tex: prevDoor ? JAMB_TEX : tex, u, side, door: false }
      }
      prevDoor = false
    }
    if (sideX < sideY) {
      tEnter = sideX
      sideX += deltaX
      cx += stepX
      side = 0
    } else {
      tEnter = sideY
      sideY += deltaY
      cy += stepY
      side = 1
    }
    if (tEnter > maxT) return null
    if (cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) return null
  }
  return null
}

function doorHit(door: DoorView, cx: number, cy: number, ox: number, oy: number, dx: number, dy: number, tEnter: number, tExit: number): Hit | null {
  if (door.open >= 1) return null
  let t: number
  let along: number
  if (door.axis === "x") {
    if (dy === 0) return null
    t = (cy + 0.5 - oy) / dy
    along = ox + t * dx - cx
  } else {
    if (dx === 0) return null
    t = (cx + 0.5 - ox) / dx
    along = oy + t * dy - cy
  }
  if (t < tEnter - 1e-9 || t > tExit + 1e-9 || t < 0) return null
  if (along < 0 || along >= 1) return null
  // The panel slides towards +along; the covered part is [open, 1).
  if (along < door.open) return null
  return { t, cellX: cx, cellY: cy, tex: door.tex, u: along - door.open, side: door.axis === "x" ? 1 : 0, door: true }
}

/** True when nothing solid lies between the two points. */
export function lineOfSight(grid: GridView, ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax
  const dy = by - ay
  const dist = Math.hypot(dx, dy)
  if (dist < 1e-6) return true
  const hit = castRay(grid, ax, ay, dx / dist, dy / dist, dist)
  return hit === null || hit.t >= dist
}
