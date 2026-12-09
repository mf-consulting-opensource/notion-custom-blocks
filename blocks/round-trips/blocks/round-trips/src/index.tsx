import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import ReactDOM from "react-dom/client"
import { App } from "./App"
import "./style.css"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

ReactDOM.createRoot(root).render(
  <NotionCustomBlock
    fallback={<p className="plain">Loading round trips…</p>}
    errorFallback={<p className="plain">Round trips couldn’t connect to Notion. Reload the page to try again.</p>}
  >
    <App />
  </NotionCustomBlock>,
)
