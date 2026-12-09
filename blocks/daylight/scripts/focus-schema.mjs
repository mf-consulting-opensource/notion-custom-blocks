// Notion settings for the properties setup creates in the Focus database. Keys match src/manifest.ts.

/** @param tasksDataSourceId the Tasks data source the one-way `Task` relation points at */
export const focusProperties = (tasksDataSourceId) => ({
  title: { config: {} },
  day: { config: {} },
  dayKey: { config: {} },
  task: { config: { data_source_id: tasksDataSourceId, type: "single_property", single_property: {} } },
  setAt: { config: {} },
})
