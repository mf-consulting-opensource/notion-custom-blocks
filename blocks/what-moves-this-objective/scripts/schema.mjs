// The one OKR schema shared by the "OKR visualiser" and "What moves this objective" blocks.
// This file is identical in both block folders, so databases set up by one work for the other.
//
// Names come from src/manifest.ts where the block declares the property, and from DEFAULTS below where it
// does not. The computed properties (relations back, formulas, rollups) are never read by either block;
// they let Notion show the same numbers the blocks show.

/** Every stored property of the three databases: semantic key → [default name, type]. */
export const DEFAULTS = {
  objectives: {
    name: "Objectives",
    properties: {
      name: ["Objective", "title"],
      owner: ["Owner", "rich_text"],
      quarter: ["Quarter", "select"],
      weight: ["Weight", "number"],
      order: ["Order", "number"],
    },
  },
  keyResults: {
    name: "Key results",
    properties: {
      name: ["Key result", "title"],
      objective: ["Objective", "relation"],
      owner: ["Owner", "rich_text"],
      unit: ["Unit", "rich_text"],
      direction: ["Direction", "select"],
      start: ["Start", "number"],
      actual: ["Actual", "number"],
      target: ["Target", "number"],
      weight: ["Weight", "number"],
      order: ["Order", "number"],
      lastCheckin: ["Last check-in", "date"],
    },
  },
  checkins: {
    name: "Check-ins",
    properties: {
      name: ["Check-in", "title"],
      keyResult: ["Key result", "relation"],
      date: ["Date", "date"],
      value: ["Actual", "number"],
      target: ["Target", "number"],
      progress: ["Progress %", "number"],
      note: ["Note", "rich_text"],
    },
  },
}

/** Which database each relation points at. Both are two-way: Notion adds the property named here on the other side. */
export const RELATIONS = {
  "keyResults.objective": { to: "objectives", back: "Key results" },
  "checkins.keyResult": { to: "keyResults", back: "Check-ins" },
}

export const DIRECTION_OPTIONS = [["Higher is better", "blue"], ["Lower is better", "orange"]]

/** Names of the computed properties. The blocks never read them. */
export const COMPUTED = {
  keyResultProgress: "Progress %", // formula on Key results
  keyResultPoints: "Weight × progress", // formula on Key results
  weightedTotal: "Weighted total", // rollup on Objectives: sum of Weight × progress
  weightTotal: "Weight total", // rollup on Objectives: sum of Weight
  objectiveProgress: "Progress %", // formula on Objectives
}

/** Property names after applying the manifest: { objectives: { title, names: { key: name }, types: { key: type } }, … } */
export function resolve(manifest) {
  return Object.fromEntries(Object.entries(DEFAULTS).map(([ds, d]) => {
    const declared = manifest[ds]?.properties ?? {}
    const names = {}
    const types = {}
    for (const [key, [name, type]] of Object.entries(d.properties)) {
      names[key] = declared[key]?.name ?? name
      types[key] = declared[key]?.type ?? type
    }
    return [ds, { title: manifest[ds]?.name ?? d.name, names, types }]
  }))
}

const q = name => JSON.stringify(name)

/** The Notion formulas and rollups, written against the resolved names. */
export function computed(r) {
  const k = r.keyResults.names
  const prop = name => `prop(${q(name)})`
  // Same rule as rollup.ts progressOf: (actual − start) ÷ (target − start), held to 0–100, whole percent.
  // Empty start, actual or target counts as 0. If start equals target, it is met (100) or not (0).
  const keyResultProgress = `let(distance, ${prop(k.target)} - ${prop(k.start)}, if(format(${prop(k.actual)}) == "" or format(${prop(k.start)}) == "" or format(${prop(k.target)}) == "", 0, if(distance == 0, if(if(${prop(k.direction)} == "Lower is better", ${prop(k.actual)} <= ${prop(k.target)}, ${prop(k.actual)} >= ${prop(k.target)}), 100, 0), round(min(100, max(0, (${prop(k.actual)} - ${prop(k.start)}) / distance * 100))))))`
  const keyResultPoints = `${prop(k.weight)} * ${prop(COMPUTED.keyResultProgress)}`
  // Same rule as rollup.ts rollup: sum(weight × progress) ÷ sum(weight), one decimal.
  const objectiveProgress = `if(${prop(COMPUTED.weightTotal)} == 0, 0, round(${prop(COMPUTED.weightedTotal)} * 10 / ${prop(COMPUTED.weightTotal)}) / 10)`
  const back = RELATIONS["keyResults.objective"].back
  const sumOf = name => ({ rollup: { relation_property_name: back, rollup_property_name: name, function: "sum" } })
  return {
    keyResults: [
      { [COMPUTED.keyResultProgress]: { formula: { expression: keyResultProgress } } },
      { [COMPUTED.keyResultPoints]: { formula: { expression: keyResultPoints } } },
    ],
    objectives: [
      { [COMPUTED.weightedTotal]: sumOf(COMPUTED.keyResultPoints), [COMPUTED.weightTotal]: sumOf(k.weight) },
      { [COMPUTED.objectiveProgress]: { formula: { expression: objectiveProgress } } },
    ],
  }
}

/** Create-database property bodies for one data source. `targets` maps a data source key to its id. */
export function creation(r, ds, targets) {
  const out = {}
  for (const [key, name] of Object.entries(r[ds].names)) {
    const type = r[ds].types[key]
    const rel = RELATIONS[`${ds}.${key}`]
    out[name] = type === "relation"
      ? { relation: { data_source_id: targets[rel.to], type: "dual_property", dual_property: { synced_property_name: rel.back } } }
      : type === "select"
        ? { select: { options: key === "direction" ? DIRECTION_OPTIONS.map(([name, color]) => ({ name, color })) : [] } }
        : type === "number"
          ? { number: { format: "number" } }
          : { [type]: {} }
  }
  return out
}
