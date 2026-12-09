// Query rows → solver inputs. Property keys are the manifest keys (src/manifest.ts).
import type { NotionPagePropertyValue, NotionPageData } from "@notionhq/custom-blocks/pages"
import type { DriverInput, StopInput } from "./solve/plan.ts"

type Item = { page: { target: { pageId: string } }; data: NotionPageData }

const text = (v: NotionPagePropertyValue | null | undefined): string => {
  if (!v || ("restricted" in v && v.restricted)) return ""
  if (v.type === "title") return v.title.map(t => t.plainText).join("").trim()
  if (v.type === "rich_text") return v.richText.map(t => t.plainText).join("").trim()
  return ""
}
const num = (v: NotionPagePropertyValue | null | undefined): number | null =>
  v && v.type === "number" && !("restricted" in v && v.restricted) ? v.number : null

export function toDriver(item: Item): DriverInput {
  const d = item.data
  return {
    id: item.page.target.pageId,
    name: text(d.getPropertyByKey("name")) || "Unnamed driver",
    depotName: text(d.getPropertyByKey("depot")) || "Depot",
    lat: num(d.getPropertyByKey("depotLat")),
    lng: num(d.getPropertyByKey("depotLng")),
  }
}

export function toStop(item: Item): StopInput {
  const d = item.data
  const rel = d.getPropertyByKey("driver")
  return {
    id: item.page.target.pageId,
    name: text(d.getPropertyByKey("name")) || "Unnamed stop",
    lat: num(d.getPropertyByKey("lat")),
    lng: num(d.getPropertyByKey("lng")),
    driverIds: rel && rel.type === "relation" && !("restricted" in rel && rel.restricted) ? rel.relation.map(r => r.id) : [],
  }
}
