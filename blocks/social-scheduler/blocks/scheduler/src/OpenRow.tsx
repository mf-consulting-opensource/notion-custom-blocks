// Opens a post's Notion row beside the block, so the saved properties are one click away.
import { useState } from "react"
import { openPage } from "@notionhq/custom-blocks/navigation"
import { pageId } from "./pageId.ts"
import { Icon } from "./icons.tsx"

type Props = { rowKey: string; label?: boolean }
export function OpenRow({ rowKey, label }: Props) {
  const [failed, setFailed] = useState("")
  const open = async () => {
    setFailed("")
    const r = await openPage(pageId(rowKey), { mode: "side_peek" })
    if (r.status === "error") setFailed(`Notion didn't open the row (${r.error.code}): ${r.error.message}`)
  }
  return (
    <>
    {failed && <span className="open-failed" role="alert">{failed}</span>}
    <button
      className={label ? "btn sm line" : "ib"}
      title="Open this post's row in Notion"
      aria-label="Open row"
      onClick={(e) => {
        e.stopPropagation()
        void open()
      }}
    >
      <Icon name="page" />{label && " Open row"}
    </button>
    </>
  )
}
