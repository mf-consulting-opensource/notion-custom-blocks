import { openPage } from "@notionhq/custom-blocks/navigation"
import { NotionPage } from "@notionhq/custom-blocks/pages"

/** The app keeps page ids without dashes (`nid`). Reads and writes accept that; openPage answers
 *  `page_unavailable` after about 5 s unless the id has its dashes (seen in Notion). */
export const pageId = (key: string) => key.replace(/-/g, "").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")

export function openRow(id: string) {
  return openPage(NotionPage.fromId(pageId(id)), { mode: "side_peek" })
}
