/** Which scene a Berlin day shows: the same all day, a different one tomorrow, round the list. */
export function sceneIndex(day: string, count: number, step = 0): number {
  if (count <= 0) return 0
  const n = Math.round(Date.parse(`${day}T12:00:00Z`) / 86400000)
  return (((n + step) % count) + count) % count
}
