// Opens a post's Notion row beside the block, so the saved properties are one click away.
import { useState } from "react"
import { openRow } from "./pageId.ts"
import type { RowPage } from "./data.ts"
import { Icon } from "./icons.tsx"

type Props = { page: RowPage; label?: boolean | string }
export function OpenRow({ page, label }: Props) {
  const [failed, setFailed] = useState("")
  const open = async () => {
    setFailed("")
    const r = await openRow(page.target.pageId)
    if (r.status === "error") setFailed(`Notion didn't open the row (${r.error.code}): ${r.error.message}`)
  }
  return (
    <>
    {failed && <span className="open-failed" role="alert">{failed}</span>}
    <button
      className={typeof label === "string" ? "src" : label ? "btn sm line" : "ib"}
      title={typeof label === "string" ? label : "Open this post's row in Notion"}
      aria-label={typeof label === "string" ? label : "Open row"}
      onClick={(e) => {
        e.stopPropagation()
        void open()
      }}
    >
      <Icon name="page" />{typeof label === "string" ? <span>{label}</span> : label && " Open row"}
    </button>
    </>
  )
}
