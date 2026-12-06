// Notion settings for the properties setup creates in the Grove database. Keys match src/manifest.ts.
import { SPECIES } from "../blocks/grove/src/grove.ts"

const COLORS = ["pink", "orange", "yellow", "blue", "green", "gray"]

/** @param tasksDataSourceId the Tasks data source the one-way `Task` relation points at */
export const groveProperties = (tasksDataSourceId) => ({
  name: { config: {} },
  planted: { config: {} },
  minutes: { config: {} },
  species: { config: { options: SPECIES.map((name, i) => ({ name, color: COLORS[i] })) } },
  finished: { config: {} },
  growth: { config: { format: "percent" } },
  waterings: { config: {} },
  wateredOn: { config: {} },
  seed: { config: {} },
  key: { config: {} },
  task: { config: { data_source_id: tasksDataSourceId, type: "single_property", single_property: {} } },
})

/** Select options the block writes by name. */
export const GROVE_WRITTEN_OPTIONS = { species: [...SPECIES] }
