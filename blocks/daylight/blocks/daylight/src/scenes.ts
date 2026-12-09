// The landscape of the day. Pictures are optional: each scene also has a gradient,
// which shows while the picture loads and stands in when the block ships without pictures.
import list from "../scenes/scenes.json"

export type Scene = { key: string; title: string; accent: string; fallback: [string, string]; large?: string; small?: string }

const files = import.meta.glob("../scenes/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>
const file = (key: string, size: number) => files[`../scenes/${key}-${size}.webp`]

export const SCENES: Scene[] = (list as Omit<Scene, "large" | "small">[]).map((s) => ({ ...s, large: file(s.key, 2560), small: file(s.key, 1280) }))
