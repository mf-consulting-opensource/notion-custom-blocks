/** Page ids compare without dashes and case. */
export const sameId = (id: string | null) => id?.replace(/-/g, "").toLowerCase() ?? null

/**
 * The containing page reference carries no id, and its snapshot has no keyed properties (it is not read through a
 * source binding). Its URL ends in the page id, which is all the module needs to find its row in Objectives.
 */
export const pageIdOf = (page: { url: string | null }) => sameId(page.url?.match(/([0-9a-f]{32})(?:[?#]|$)/i)?.[1] ?? null)
