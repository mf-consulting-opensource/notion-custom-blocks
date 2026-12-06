import { NotionCustomBlock, useTheme } from "@notionhq/custom-blocks/react"
import { useLayoutEffect } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { boundPropertyId, makeNotionIO, useNotionPlan } from "./notion-store.ts"
import "./style.css"

const io = makeNotionIO(boundPropertyId)

function Block() {
  const theme = useTheme()
  useLayoutEffect(() => {
    document.documentElement.dataset.look = theme
  }, [theme])
  return <App data={useNotionPlan()} io={io} />
}

createRoot(document.getElementById("root")!).render(
  <NotionCustomBlock fallback={<p className="state">Loading the plan…</p>} errorFallback={<p className="state" role="alert">The plan couldn't start. Reload the page to try again.</p>}>
    <Block />
  </NotionCustomBlock>,
)
