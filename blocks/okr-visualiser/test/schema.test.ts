import { describe, expect, it } from "vitest"
// @ts-expect-error plain JavaScript module without types
import { COMPUTED, DEFAULTS, RELATIONS, computed, creation, resolve } from "../scripts/schema.mjs"
import { DATA_SOURCES } from "../src/manifest"

describe("shared schema", () => {
  it("declares only properties of the shared schema, with the same names and types", () => {
    for (const [ds, decl] of Object.entries(DATA_SOURCES)) {
      expect(decl.name).toBe(DEFAULTS[ds].name)
      for (const [key, prop] of Object.entries(decl.properties)) expect([prop.name, prop.type]).toEqual(DEFAULTS[ds].properties[key])
    }
  })
  it("writes the formulas that match rollup.ts", () => {
    const c = computed(resolve(DATA_SOURCES))
    expect(c.keyResults[0][COMPUTED.keyResultProgress].formula.expression).toBe(
      `let(distance, prop("Target") - prop("Start"), if(format(prop("Actual")) == "" or format(prop("Start")) == "" or format(prop("Target")) == "", 0, if(distance == 0, if(if(prop("Direction") == "Lower is better", prop("Actual") <= prop("Target"), prop("Actual") >= prop("Target")), 100, 0), round(min(100, max(0, (prop("Actual") - prop("Start")) / distance * 100))))))`,
    )
    expect(c.keyResults[1][COMPUTED.keyResultPoints].formula.expression).toBe(`prop("Weight") * prop("Progress %")`)
    expect(c.objectives[1][COMPUTED.objectiveProgress].formula.expression).toBe(
      `if(prop("Weight total") == 0, 0, round(prop("Weighted total") * 10 / prop("Weight total")) / 10)`,
    )
  })
  it("follows a rename in the manifest", () => {
    const renamed = { ...DATA_SOURCES, keyResults: { ...DATA_SOURCES.keyResults, properties: { ...DATA_SOURCES.keyResults.properties, actual: { name: "Current", type: "number" } } } }
    expect(computed(resolve(renamed)).keyResults[0][COMPUTED.keyResultProgress].formula.expression).toContain(`prop("Current")`)
  })
  it("creates two-way relations to the right data sources", () => {
    const r = resolve(DATA_SOURCES)
    const body = creation(r, "keyResults", { objectives: "objectives-id" })
    expect(body.Objective.relation).toEqual({ data_source_id: "objectives-id", type: "dual_property", dual_property: { synced_property_name: RELATIONS["keyResults.objective"].back } })
    expect(body.Direction.select.options.map((o: { name: string }) => o.name)).toEqual(["Higher is better", "Lower is better"])
  })
})
