import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import ReactDOM from "react-dom/client"
import { App } from "./App.tsx"
import "./index.css"
import { notionStore } from "./notion-store.ts"
import { StoreProvider } from "./store.ts"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

ReactDOM.createRoot(root).render(
  <NotionCustomBlock>
    <StoreProvider value={notionStore}>
      <App />
    </StoreProvider>
  </NotionCustomBlock>,
)
